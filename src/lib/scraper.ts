import dns from "node:dns/promises";
import net from "node:net";
import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";

// Bounded, server-side page extraction shared by live sync and the admin
// mapping UI. This deliberately does not run arbitrary browser JavaScript.
export type ScrapeField = "name" | "price" | "unit" | "brand" | "url" | "availability" | "image";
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
    return normalized === "::1" || normalized === "::" || normalized.startsWith("fc") ||
      normalized.startsWith("fd") || normalized.startsWith("fe8") || normalized.startsWith("fe9") ||
      normalized.startsWith("fea") || normalized.startsWith("feb") || normalized.startsWith("ff") ||
      normalized.startsWith("::ffff:10.") || normalized.startsWith("::ffff:192.168.") ||
      normalized.startsWith("::ffff:127.");
  }
  return false;
}

async function safeUrl(raw: string): Promise<URL> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Enter a valid page URL"); }
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only HTTP and HTTPS pages are supported");
  if (url.username || url.password) throw new Error("URLs with embedded credentials are not allowed");

  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (isPrivateIp(host)) throw new Error("Private network targets are not allowed");
  if (!net.isIP(host)) {
    let addresses: { address: string }[];
    try {
      addresses = await Promise.race([
        dns.lookup(host, { all: true, verbatim: true }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Host lookup timed out")), 2_000)),
      ]);
    } catch { throw new Error("Could not resolve the page host"); }
    if (!addresses.length || addresses.some((entry) => isPrivateIp(entry.address))) {
      throw new Error("Page host resolves to a private network address");
    }
  }
  return url;
}

// Browser proof capture uses the same public-network boundary as HTTP
// harvesting so provider-controlled redirects can never reach loopback/LAN.
export async function assertPublicUrl(raw: string): Promise<URL> {
  return safeUrl(raw);
}

async function readBounded(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_HTML_BYTES) throw new Error("Page is larger than the 2 MB scrape limit");
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

async function fetchPage(start: URL, headers: Record<string, string>, options: { allowFeeds?: boolean } = {}): Promise<{ url: URL; html: string; contentType: string }> {
  let url = start;
  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt++) {
    const response = await fetch(url, {
      redirect: "manual",
      headers: { "user-agent": "MyPriceLensBot/1.0 (+https://pricelens.app)", accept: options.allowFeeds ? "application/rss+xml,application/atom+xml,application/xml,text/xml,application/xhtml+xml,text/html,application/json,text/plain;q=0.8" : "text/html,application/xhtml+xml,application/json,text/plain;q=0.8", ...headers },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || attempt === MAX_REDIRECTS) throw new Error("Too many page redirects");
      url = await safeUrl(new URL(location, url).toString());
      continue;
    }
    if (!response.ok) throw new Error(`Page returned HTTP ${response.status}`);
    const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
    if (contentType && !(options.allowFeeds ? /(html|xhtml|json|xml|rss|atom|text\/plain)/.test(contentType) : /(html|xhtml|json|text\/plain)/.test(contentType))) throw new Error("Page is not an HTML or text document");
    return { url, html: await readBounded(response), contentType };
  }
  throw new Error("Could not fetch page");
}

/** Fetch a bounded public RSS/Atom document using the scraper's SSRF and
 * redirect protections. Consumers should parse the returned text as XML. */
export async function fetchPublicDocument(rawUrl: string): Promise<{ url: string; text: string; contentType: string }> {
  const start = await safeUrl(rawUrl);
  const fetched = await fetchPage(start, {}, { allowFeeds: true });
  return { url: fetched.url.toString(), text: fetched.html, contentType: fetched.contentType };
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
      out.push({ name: clean(String(name ?? "")), price: clean(String(price ?? "")), unit: clean(String(pick(["unit", "uom"]) ?? "")), brand: clean(String(pick(["brand", "manufacturer"]) ?? "")), availability: clean(String(pick(["availability", "stock", "instock"]) ?? "")), image: rawImage ? resolve(rawImage) : "", url: rawUrl ? resolve(rawUrl) : pageUrl.toString() });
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

export async function scrapePage(rawUrl: string, config: Partial<ScrapeConfig> = {}): Promise<ScrapeResult> {
  const start = await safeUrl(rawUrl);
  const headers = Object.fromEntries(Object.entries(config.headers ?? {}).filter(([key, value]) =>
    /^(accept-language|cache-control|user-agent)$/i.test(key) && typeof value === "string" && value.length <= 200));
  const fetched = await fetchPage(start, headers);
  if (fetched.contentType.includes("json")) {
    const items = jsonItems(fetched.html, fetched.url);
    return { url: fetched.url.toString(), title: null, text: clean(fetched.html).slice(0, MAX_TEXT_CHARS), items, jsonLd: [], mapSample: fetched.html.slice(0, 40_000), fetchedAt: new Date().toISOString() };
  }
  const source = cheerio.load(fetched.html);
  const jsonLd = parseJsonLd(source);
  const title = clean(source("title").first().text()) || null;
  const $ = cheerio.load(fetched.html);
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
      .map(([field, selector]) => [field, readSelector($, root, selector, fetched.url)])
      .filter(([, value]) => value),
  )).filter((item) => Object.keys(item).length);
  return {
    url: fetched.url.toString(), title, text: clean($("body").text()).slice(0, MAX_TEXT_CHARS),
    items: items.length ? items : jsonLdItems(jsonLd, fetched.url), jsonLd,
    mapSample: buildMapSample(fetched.html), fetchedAt: new Date().toISOString(),
  };
}
