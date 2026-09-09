import dns from "node:dns/promises";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import { gunzipSync } from "node:zlib";
import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";

// Bounded, server-side page extraction shared by live sync and the admin
// mapping UI. This deliberately does not run arbitrary browser JavaScript.
export type ScrapeField = "name" | "price" | "unit" | "brand" | "url" | "availability" | "image" | "description" | "sku" | "barcode" | "category";
export type ScrapeConfig = {
  selectors: Partial<Record<ScrapeField, string>>;
  itemSelector?: string;
  headers?: Record<string, string>;
};
export type ScrapeResult = {
  url: string;
  title: string | null;
  text: string;
  items: Record<string, string>[];
  jsonLd: unknown[];
  mapSample: string;
  fetchedAt: string;
};

const MAX_HTML_BYTES = 2_000_000;
const MAX_TEXT_CHARS = 120_000;
const MAX_ITEMS = 500;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 15_000;
const DNS_CACHE_MS = 5 * 60_000;
const DNS_CACHE_MAX = 256;
const dnsCache = new Map<string, { expiresAt: number; addresses: Array<{ address: string; family: 4 | 6 }> }>();
const dnsInFlight = new Map<string, Promise<Array<{ address: string; family: 4 | 6 }>>>();

export function decodePageBody(bytes: Buffer, encoding: string): Buffer {
  const compressed = encoding === "gzip" || (bytes[0] === 0x1f && bytes[1] === 0x8b);
  const decoded = compressed ? gunzipSync(bytes, { maxOutputLength: MAX_HTML_BYTES }) : bytes;
  if (decoded.length > MAX_HTML_BYTES) throw new Error("Decompressed page is larger than the 2 MB scrape limit");
  return decoded;
}

function isPrivateIp(address: string): boolean {
  const normalized = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (net.isIP(normalized) === 4) {
    const octets = normalized.split(".").map(Number);
    const [a, b] = octets;
    return a === 0 || a === 10 || a === 127 || a === 169 && b === 254 ||
      a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 ||
      a === 100 && b >= 64 && b <= 127 || a === 198 && (b === 18 || b === 19) ||
      a >= 224;
  }
  if (net.isIP(normalized) === 6) {
    const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
    if (mapped) return isPrivateIp(mapped);
    return normalized === "::1" || normalized === "::" || normalized.startsWith("fc") ||
      normalized.startsWith("fd") || normalized.startsWith("fe8") || normalized.startsWith("fe9") ||
      normalized.startsWith("fea") || normalized.startsWith("feb") || normalized.startsWith("ff") ||
      normalized.startsWith("::ffff:10.") || normalized.startsWith("::ffff:192.168.") ||
      normalized.startsWith("::ffff:127.");
  }
  return false;
}

async function resolveWithDoh(host: string): Promise<Array<{ address: string; family: 4 | 6 }>> {
  const query = `/dns-query?name=${encodeURIComponent(host)}&type=A`;
  return new Promise((resolve, reject) => {
    const request = https.request({
      host: "1.1.1.1",
      servername: "cloudflare-dns.com",
      path: query,
      method: "GET",
      headers: { host: "cloudflare-dns.com", accept: "application/dns-json" },
      timeout: 3_000,
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { if (body.length < 32_000) body += chunk; });
      response.on("end", () => {
        try {
          const payload = JSON.parse(body) as { Answer?: Array<{ type?: number; data?: string }> };
          const addresses = (payload.Answer ?? [])
            .filter((answer) => answer.type === 1 && net.isIP(answer.data ?? "") === 4)
            .map((answer) => ({ address: String(answer.data), family: 4 as const }));
          if (!addresses.length) reject(new Error("DNS-over-HTTPS returned no public address"));
          else resolve(addresses);
        } catch (error) { reject(error); }
      });
    });
    request.on("timeout", () => request.destroy(new Error("DNS-over-HTTPS timed out")));
    request.on("error", reject);
    request.end();
  });
}

async function resolvePublicHost(host: string): Promise<Array<{ address: string; family: 4 | 6 }>> {
  if (net.isIP(host)) return [{ address: host, family: net.isIP(host) as 4 | 6 }];
  const cached = dnsCache.get(host);
  if (cached && cached.expiresAt > Date.now()) {
    dnsCache.delete(host);
    dnsCache.set(host, cached);
    return cached.addresses;
  }
  if (cached) dnsCache.delete(host);
  const pending = dnsInFlight.get(host);
  if (pending) return pending;
  const lookup = (async () => {
    let addresses: Array<{ address: string; family: 4 | 6 }>;
    try {
      addresses = await Promise.race([
        dns.lookup(host, { all: true, verbatim: true }) as Promise<Array<{ address: string; family: 4 | 6 }>>,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Host lookup timed out")), 2_000)),
      ]);
    } catch {
      addresses = await resolveWithDoh(host);
    }
    if (!addresses.length) throw new Error("Could not resolve the page host");
    if (addresses.some((entry) => isPrivateIp(entry.address))) throw new Error("Page host resolves to a private network address");
    while (dnsCache.size >= DNS_CACHE_MAX) dnsCache.delete(dnsCache.keys().next().value!);
    dnsCache.set(host, { expiresAt: Date.now() + DNS_CACHE_MS, addresses });
    return addresses;
  })();
  dnsInFlight.set(host, lookup);
  try { return await lookup; }
  finally { if (dnsInFlight.get(host) === lookup) dnsInFlight.delete(host); }
}

async function safeUrl(raw: string): Promise<URL> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Enter a valid page URL"); }
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only HTTP and HTTPS pages are supported");
  if (url.username || url.password) throw new Error("URLs with embedded credentials are not allowed");

  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (isPrivateIp(host)) throw new Error("Private network targets are not allowed");
  try { await resolvePublicHost(host); }
  catch (error) { throw new Error(error instanceof Error ? error.message : "Could not resolve the page host"); }
  return url;
}

// Browser proof capture uses the same public-network boundary as HTTP
// harvesting so provider-controlled redirects can never reach loopback/LAN.
export async function assertPublicUrl(raw: string): Promise<URL> {
  return safeUrl(raw);
}

async function requestPage(url: URL, headers: Record<string, string>, method = "GET", body?: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<{ status: number; location?: string; contentType: string; contentLength: number | null; body: string }> {
  const addresses = await resolvePublicHost(url.hostname);
  const selected = addresses[0];
  if (!selected?.address) throw new Error("Could not resolve the page host");
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const request = transport.request({
      protocol: url.protocol,
      hostname: selected.address,
      port: url.port || (url.protocol === "https:" ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method,
      headers: { ...headers, host: url.host, "accept-encoding": "gzip, identity;q=0.5", ...(body ? { "content-length": Buffer.byteLength(body) } : {}) },
      ...(url.protocol === "https:" ? { servername: url.hostname } : {}),
    }, (response) => {
      const chunks: Buffer[] = [];
      let total = 0;
      response.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > MAX_HTML_BYTES) {
          response.destroy(new Error("Page is larger than the 2 MB scrape limit"));
          return;
        }
        chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => {
        try {
          const bytes = Buffer.concat(chunks);
          const encoding = String(response.headers["content-encoding"] ?? "").toLowerCase();
          if (encoding && encoding !== "identity" && encoding !== "gzip") throw new Error(`Unsupported provider compression: ${encoding}`);
          // maxOutputLength stops decompression before a zip bomb can allocate
          // an unbounded output buffer on the worker event loop.
          const decoded = decodePageBody(bytes, encoding);
          resolve({
            status: response.statusCode ?? 0,
            location: response.headers.location,
            contentType: String(response.headers["content-type"] ?? "").toLowerCase(),
            contentLength: Number(response.headers["content-length"] ?? 0) || null,
            body: decoded.toString("utf8"),
          });
        } catch (error) { reject(error instanceof Error ? error : new Error("Could not decompress provider response")); }
      });
    });
    const boundedTimeout = Math.max(1_000, Math.min(120_000, timeoutMs));
    const totalTimer = setTimeout(() => request.destroy(new Error("Page fetch timed out")), boundedTimeout);
    totalTimer.unref();
    request.setTimeout(boundedTimeout, () => request.destroy(new Error("Page fetch timed out")));
    request.once("close", () => clearTimeout(totalTimer));
    request.on("error", reject);
    request.end(body);
  });
}

/** Probe a public resource while pinning each request to the address already
 * validated by the SSRF guard. Redirect targets are revalidated independently. */
export async function probePublicResource(raw: string, options: { timeoutMs?: number; maxBytes?: number; contentTypePrefix?: string } = {}) {
  let url = await safeUrl(raw);
  for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
    for (const method of ["HEAD", "GET"] as const) {
      const response = await requestPage(url, method === "GET" ? { range: "bytes=0-2047", "user-agent": "MyPriceLensImporter/1.0" } : { "user-agent": "MyPriceLensImporter/1.0" }, method, undefined, options.timeoutMs ?? 6_000);
      if (response.status >= 300 && response.status < 400) {
        if (!response.location || redirect === MAX_REDIRECTS) throw new Error("Too many resource redirects");
        url = await safeUrl(new URL(response.location, url).toString());
        break;
      }
      const oversized = response.contentLength != null && response.contentLength > (options.maxBytes ?? 12 * 1024 * 1024);
      const expectedType = !options.contentTypePrefix || response.contentType.startsWith(options.contentTypePrefix);
      if (response.status >= 200 && response.status < 300 && !oversized && expectedType) return { url: url.toString(), status: response.status, contentType: response.contentType, bytes: response.contentLength, method };
      if (method === "GET") return { url: url.toString(), status: response.status, contentType: response.contentType, bytes: response.contentLength, method };
    }
  }
  throw new Error("Resource probe did not complete");
}

async function fetchPage(start: URL, headers: Record<string, string>, options: { allowFeeds?: boolean; timeoutMs?: number } = {}): Promise<{ url: URL; html: string; contentType: string }> {
  let url = start;
  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt++) {
    const response = await requestPage(url, { "user-agent": "MyPriceLensBot/1.0 (+https://pricelens.app)", accept: options.allowFeeds ? "application/rss+xml,application/atom+xml,application/xml,text/xml,application/xhtml+xml,text/html,application/json,text/plain;q=0.8" : "text/html,application/xhtml+xml,application/json,text/plain;q=0.8", ...headers }, "GET", undefined, options.timeoutMs);
    if (response.status >= 300 && response.status < 400) {
      const location = response.location;
      if (!location || attempt === MAX_REDIRECTS) throw new Error("Too many page redirects");
      url = await safeUrl(new URL(location, url).toString());
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new Error(`Page returned HTTP ${response.status}`);
    const contentType = response.contentType;
    if (contentType && !(options.allowFeeds ? /(html|xhtml|json|xml|rss|atom|text\/plain)/.test(contentType) : /(html|xhtml|json|text\/plain)/.test(contentType))) throw new Error("Page is not an HTML or text document");
    if (/(html|xhtml|text\/plain)/.test(contentType)) {
      const sample = response.body.slice(0, 250_000);
      if (/<title[^>]*>\s*(?:just a moment|checking your browser)/i.test(sample) || /cf-chl-|\/challenge-platform\//i.test(sample)) throw new Error("JS_CHALLENGE: provider returned a browser challenge page");
      if (/<title[^>]*>[^<]*(?:access denied|forbidden)/i.test(sample)) throw new Error("ACCESS_DENIED: provider denied page access");
      if (/(?:id|class)=["'][^"']*captcha|g-recaptcha|hcaptcha/i.test(sample)) throw new Error("CAPTCHA: provider requires human verification");
    }
    return { url, html: response.body, contentType };
  }
  throw new Error("Could not fetch page");
}

/** Fetch a bounded public RSS/Atom document using the scraper's SSRF and
 * redirect protections. Consumers should parse the returned text as XML. */
export async function fetchPublicDocument(rawUrl: string, timeoutMs?: number): Promise<{ url: string; text: string; contentType: string }> {
  const start = await safeUrl(rawUrl);
  const fetched = await fetchPage(start, {}, { allowFeeds: true, timeoutMs });
  return { url: fetched.url.toString(), text: fetched.html, contentType: fetched.contentType };
}

export type PublicRequestOptions = {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
};

const SAFE_PROVIDER_HEADERS = /^(?:accept|accept-language|content-type|x-requested-with|x-api-version|x-client-version|x-location-detail)$/i;

/** Execute a definition-driven public API request with the same DNS pinning,
 * SSRF, redirect, response-size, and timeout controls as page harvesting.
 * Credentials, Cookie, Authorization, Host, and forwarding headers are never
 * accepted from database definitions. Authenticated sessions use the separate
 * worker-local Playwright context instead. */
export async function fetchPublicRequest(rawUrl: string, options: PublicRequestOptions = {}): Promise<{ url: string; text: string; contentType: string; status: number }> {
  const method = options.method ?? "GET";
  const body = method === "POST" ? options.body : undefined;
  if (body && Buffer.byteLength(body) > 100_000) throw new Error("Provider API request is larger than the 100 KB limit");
  const configuredHeaders = Object.fromEntries(Object.entries(options.headers ?? {}).filter(([key, value]) =>
    SAFE_PROVIDER_HEADERS.test(key) && typeof value === "string" && value.length <= 500));
  let url = await safeUrl(rawUrl);
  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt++) {
    const response = await requestPage(url, {
      "user-agent": "MyPriceLensBot/1.0 (+https://pricelens.app)",
      accept: "application/json, text/plain;q=0.9",
      ...(body ? { "content-type": "application/json" } : {}),
      ...configuredHeaders,
    }, method, body, options.timeoutMs);
    if (response.status >= 300 && response.status < 400) {
      if (!response.location || attempt === MAX_REDIRECTS) throw new Error("Too many provider API redirects");
      const next = await safeUrl(new URL(response.location, url).toString());
      if (next.origin !== url.origin) throw new Error("Provider API redirected to another origin");
      url = next;
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new Error(`Provider API returned HTTP ${response.status}`);
    if (response.contentType && !/json|text\/plain/.test(response.contentType)) throw new Error("Provider API did not return JSON");
    try { JSON.parse(response.body); } catch { throw new Error("Provider API returned invalid JSON"); }
    return { url: url.toString(), text: response.body, contentType: response.contentType, status: response.status };
  }
  throw new Error("Provider API request did not complete");
}

/** Bounded public JSON POST for provider catalog endpoints. The same DNS,
 * SSRF, response-size, and timeout controls apply as document harvesting. */
export async function fetchPublicJson(rawUrl: string, body: Record<string, unknown>, timeoutMs?: number): Promise<{ url: string; value: unknown; contentType: string }> {
  const response = await fetchPublicRequest(rawUrl, { method: "POST", body: JSON.stringify(body), timeoutMs });
  return { url: response.url, value: JSON.parse(response.text), contentType: response.contentType };
}

function clean(value: string): string { return value.replace(/\s+/g, " ").trim(); }

function parseJsonLd($: cheerio.CheerioAPI): unknown[] {
  const values: unknown[] = [];
  $("script[type='application/ld+json']").slice(0, 30).each((_, node) => {
    try {
      const parsed = JSON.parse($(node).text());
      if (Array.isArray(parsed)) values.push(...parsed.slice(0, 100));
      else values.push(parsed);
    } catch { /* malformed third-party JSON-LD is ignored */ }
  });
  return values.slice(0, 100);
}

function readSelector($: cheerio.CheerioAPI, root: AnyNode, rawSelector: string | undefined, pageUrl: URL): string {
  if (!rawSelector?.trim()) return "";
  const source = rawSelector.trim();
  const attrMatch = source.match(/^(.*?)(?:::attr\(([^)]+)\)|@([a-zA-Z_:][-a-zA-Z0-9_:.]*))$/);
  const selector = (attrMatch?.[1] || source).trim();
  const attr = attrMatch?.[2] || attrMatch?.[3];
  try {
    const scope = /^(?:meta|title|link)\b/i.test(selector) ? $.root() : $(root);
    const node = scope.is(selector) ? scope.first() : scope.find(selector).first();
    if (!node.length) return "";
    const result = clean(attr ? node.attr(attr) ?? "" : node.text());
    if ((attr === "href" || attr === "src") && result) {
      try { return new URL(result, pageUrl).toString(); } catch { return result; }
    }
    return result;
  } catch { return ""; }
}

function jsonLdItems(jsonLd: unknown[], pageUrl: URL): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach(visit); return; }
    const node = value as Record<string, unknown>;
    const type = String(node["@type"] ?? "").toLowerCase();
    if (type.includes("product") || (node.name && (node.offers || node.price))) {
      const offers = (node.offers && typeof node.offers === "object" ? node.offers : {}) as Record<string, unknown>;
      const image = Array.isArray(node.image) ? node.image[0] : node.image;
      const rawUrl = String(node.url ?? "");
      const resolve = (raw: string) => { try { return new URL(raw, pageUrl).toString(); } catch { return raw; } };
      out.push({
        name: clean(String(node.name ?? "")), price: clean(String(offers.sale_price ?? offers.price ?? node.price ?? "")),
        unit: clean(String(node.unit ?? "")), brand: clean(typeof node.brand === "object" && node.brand ? String((node.brand as Record<string, unknown>).name ?? "") : String(node.brand ?? "")),
        availability: clean(String(offers.availability ?? node.availability ?? "")),
        description: clean(String(node.description ?? "")), sku: clean(String(node.sku ?? offers.sku ?? "")),
        barcode: clean(String(node.gtin13 ?? node.gtin12 ?? node.gtin ?? "")), category: clean(String(node.category ?? "")),
        image: image ? resolve(String(image)) : "", url: rawUrl ? resolve(rawUrl) : pageUrl.toString(),
      });
    }
    visit(node.itemListElement); visit(node.mainEntity);
  };
  jsonLd.forEach(visit);
  return out.filter((item) => item.name || item.price).slice(0, MAX_ITEMS);
}

function jsonItems(raw: string, pageUrl: URL): Record<string, string>[] {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return []; }
  const out: Record<string, string>[] = [];
  const find = (value: unknown) => {
    if (out.length >= MAX_ITEMS || value == null) return;
    if (Array.isArray(value)) { value.forEach(find); return; }
    if (typeof value !== "object") return;
    const node = value as Record<string, unknown>;
    const offers = node.offers && typeof node.offers === "object" ? node.offers as Record<string, unknown> : {};
    const pick = (keys: string[]) => {
      const key = Object.keys(node).find((candidate) => keys.includes(candidate.toLowerCase()));
      return key ? node[key] : undefined;
    };
    const name = pick(["name", "title", "productname", "product_name"]);
    const price = pick(["price", "amount", "cost", "value"]) ?? offers.price;
    if (name != null || price != null) {
      const rawImage = String(pick(["image", "imageurl", "image_url"]) ?? "");
      const rawUrl = String(pick(["url", "href", "link"]) ?? "");
      const resolve = (rawValue: string) => { try { return new URL(rawValue, pageUrl).toString(); } catch { return rawValue; } };
      out.push({ name: clean(String(name ?? "")), price: clean(String(price ?? "")), unit: clean(String(pick(["unit", "uom"]) ?? "")), brand: clean(String(pick(["brand", "manufacturer"]) ?? "")), availability: clean(String(pick(["availability", "stock", "instock"]) ?? "")), description: clean(String(pick(["description", "details", "summary"]) ?? "")), sku: clean(String(pick(["sku", "productid", "product_id"]) ?? "")), barcode: clean(String(pick(["barcode", "gtin", "ean"]) ?? "")), category: clean(String(pick(["category", "categoryname", "category_name"]) ?? "")), image: rawImage ? resolve(rawImage) : "", url: rawUrl ? resolve(rawUrl) : pageUrl.toString() });
    }
    Object.values(node).forEach(find);
  };
  find(parsed);
  return out;
}

function buildMapSample(html: string): string {
  const $ = cheerio.load(html);
  $("script,style,noscript,template,svg,iframe,object,embed").remove();
  $("*").each((_, node) => {
    const element = $(node);
    const allowed = new Set(["id", "class", "itemprop", "property", "name", "content", "href", "src", "title", "alt", "aria-label", "data-testid"]);
    for (const name of Object.keys(node.type === "tag" ? node.attribs : {})) {
      if (!allowed.has(name)) element.removeAttr(name);
      else {
        const value = element.attr(name);
        if (value && value.length > 240) element.attr(name, value.slice(0, 240));
      }
    }
  });
  return ($("body").html() ?? $.html()).replace(/<!--([\s\S]*?)-->/g, "").slice(0, 40_000);
}

export function scrapeDocument(html: string, rawUrl: string | URL, config: Partial<ScrapeConfig> = {}, contentType = "text/html"): ScrapeResult {
  const pageUrl = rawUrl instanceof URL ? rawUrl : new URL(rawUrl);
  if (contentType.includes("json")) {
    const items = jsonItems(html, pageUrl);
    return { url: pageUrl.toString(), title: null, text: clean(html).slice(0, MAX_TEXT_CHARS), items, jsonLd: [], mapSample: html.slice(0, 40_000), fetchedAt: new Date().toISOString() };
  }
  const source = cheerio.load(html);
  const jsonLd = parseJsonLd(source);
  const title = clean(source("title").first().text()) || null;
  const $ = cheerio.load(html);
  $("script,style,noscript,template,svg").remove();
  const selectors = config.selectors ?? {};
  let roots: AnyNode[] = [];
  if (config.itemSelector?.trim()) {
    try { roots = $(config.itemSelector.trim()).slice(0, MAX_ITEMS).toArray(); }
    catch { throw new Error("Invalid item CSS selector"); }
  }
  if (!roots.length) roots = [$("body")[0] ?? $.root()[0]];
  const items = roots.map((root) => Object.fromEntries(
    (Object.entries(selectors) as [string, string][])
      .map(([field, selector]) => [field, readSelector($, root, selector, pageUrl)])
      .filter(([, value]) => value),
  )).filter((item) => Object.keys(item).length);
  return {
    url: pageUrl.toString(), title, text: clean($("body").text()).slice(0, MAX_TEXT_CHARS),
    items: items.length ? items : jsonLdItems(jsonLd, pageUrl), jsonLd,
    mapSample: buildMapSample(html), fetchedAt: new Date().toISOString(),
  };
}

export async function scrapePage(rawUrl: string, config: Partial<ScrapeConfig> = {}, timeoutMs?: number): Promise<ScrapeResult> {
  const start = await safeUrl(rawUrl);
  const headers = Object.fromEntries(Object.entries(config.headers ?? {}).filter(([key, value]) =>
    /^(accept-language|cache-control|user-agent)$/i.test(key) && typeof value === "string" && value.length <= 200));
  const fetched = await fetchPage(start, headers, { timeoutMs });
  return scrapeDocument(fetched.html, fetched.url, config, fetched.contentType);
}
