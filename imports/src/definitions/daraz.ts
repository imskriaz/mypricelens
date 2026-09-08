import * as cheerio from "cheerio";
import { hashItems, inferUnit, mapConcurrent, normalizeItem, parseAdapterConfig } from "../core/helpers";
import { fetchHarvestDocument } from "../core/browser";
import type { HarvestDriver, HarvestedItem, KnownListingTarget } from "../core/types";

function safeProviderUrl(raw: string | null | undefined, hosts: string[]): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw, `https://${hosts[0]}`);
    return hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)) ? url.toString() : null;
  } catch { return null; }
}

async function readProduct(url: string, target: KnownListingTarget | undefined, timeoutMs: number, browserFallback: boolean, hosts: string[]): Promise<{ item: HarvestedItem; strategy: "HTTP" | "BROWSER" } | null> {
  const fetched = await fetchHarvestDocument(url, timeoutMs, browserFallback);
  const page = fetched.document;
  const $ = cheerio.load(page.text);
  const jsonLd = $("script[type='application/ld+json']").toArray().flatMap((node) => {
    try {
      const value = JSON.parse($(node).text()) as unknown;
      return Array.isArray(value) ? value : [value];
    } catch { return []; }
  });
  const product = jsonLd.find((value) => value && typeof value === "object" && String((value as Record<string, unknown>)["@type"] ?? "").toLowerCase().includes("product")) as Record<string, unknown> | undefined;
  const offers = product?.offers && typeof product.offers === "object" ? product.offers as Record<string, unknown> : {};
  const name = String(product?.name ?? $("h1").first().text() ?? "").replace(/\s+/g, " ").trim();
  const price = String(offers.price ?? page.text.match(/(?:\\?"pdt_price\\?"\s*:\s*\\?"[^0-9]*)([0-9,.]+)/i)?.[1] ?? "");
  const imageValue = Array.isArray(product?.image) ? product.image[0] : product?.image;
  const canonical = safeProviderUrl(String(product?.url ?? page.url), hosts) ?? page.url;
  const item = normalizeItem({ name, price, image: String(imageValue ?? ""), url: canonical, availability: String(offers.availability ?? ""), description: String(product?.description ?? ""), sku: String(product?.sku ?? ""), category: String(product?.category ?? "") }, page.url, target?.matchKey);
  return item ? { item: { ...item, unit: inferUnit(name), brand: typeof product?.brand === "object" && product.brand ? String((product.brand as Record<string, unknown>).name ?? "") || undefined : undefined, sourceKind: "DETAIL_PAGE", locatorType: "URL_PATTERN", itemLocator: new URL(canonical).pathname }, strategy: fetched.strategy } : null;
}

function collectMartItems(html: string, pageUrl: string, hosts: string[]): HarvestedItem[] {
  const $ = cheerio.load(html);
  const raw: HarvestedItem[] = [];
  $("script.J_dynamic_data[type='text/data'], script.J_dynamic_data").each((_, node) => {
    try {
      const value = JSON.parse($(node).text()) as unknown;
      const visit = (entry: unknown) => {
        if (Array.isArray(entry)) { entry.forEach(visit); return; }
        if (!entry || typeof entry !== "object") return;
        const row = entry as Record<string, unknown>;
        const url = safeProviderUrl(typeof row.itemUrl === "string" ? row.itemUrl : null, hosts);
        const name = String(row.itemTitle ?? "").trim();
        const item = url ? normalizeItem({ name, price: String(row.itemDiscountPrice ?? row.itemPrice ?? ""), image: String(row.itemImg ?? ""), url, availability: "in stock", unit: inferUnit(name) ?? "" }, pageUrl) : null;
        if (item && url) raw.push({ ...item, sourceKind: "DETAIL_PAGE", locatorType: "PRODUCT_ID", itemLocator: String(row.itemId ?? new URL(url).pathname) });
        Object.values(row).forEach(visit);
      };
      visit(value);
    } catch { /* unrelated malformed component data */ }
  });
  return [...new Map(raw.map((item) => [item.url, item])).values()];
}

export const darazDriver: HarvestDriver = {
  adapterKey: "daraz",
  version: "2026-09-07.1",
  async harvest(input) {
    const config = parseAdapterConfig(input.adapterConfig);
    const catalogUrl = typeof config.catalogUrl === "string" && config.catalogUrl.trim() ? config.catalogUrl : (() => { throw new Error("DEFINITION_CONFIG: catalogUrl is required"); })();
    const hosts = Array.isArray(config.hosts) ? config.hosts.filter((value): value is string => typeof value === "string" && Boolean(value.trim())).map((value) => value.toLowerCase().trim()) : [];
    if (!hosts.length) throw new Error("DEFINITION_CONFIG: hosts is required");
    const browserFallback = config.browserFallback === true;
    if (input.targets.length) {
      const failures: string[] = [];
      const candidates = input.targets.slice(0, input.maxItems).flatMap((target) => {
        const url = [target.url, ...target.sources.filter((source) => source.kind === "DETAIL_PAGE").map((source) => source.url)].map((value) => safeProviderUrl(value, hosts)).find((value): value is string => Boolean(value));
        return url ? [{ target, url }] : [];
      });
      const found = await mapConcurrent(candidates, 6, async ({ target, url }) => {
        try { return await readProduct(url, target, input.timeoutMs, browserFallback, hosts); } catch (error) { failures.push(`${target.matchKey}: ${error instanceof Error ? error.message : "fetch failed"}`); return null; }
      });
      const harvested = found.filter((value): value is NonNullable<typeof value> => Boolean(value));
      const items = harvested.map((value) => value.item);
      return { items, strategy: harvested.some((value) => value.strategy === "BROWSER") ? "BROWSER" : "HTTP", requestedUrl: catalogUrl, responseHash: hashItems(items), adapterVersion: this.version, failures, metadata: { targets: input.targets.length, harvested: items.length, failedTargets: failures.slice(0, 20) } };
    }
    const fetched = await fetchHarvestDocument(catalogUrl, input.timeoutMs, browserFallback);
    const page = fetched.document;
    const catalog = collectMartItems(page.text, page.url, hosts);
    if (!catalog.length) throw new Error("EMPTY_CATALOG: Daraz Mart page contained no valid product records");
    const offset = Math.max(0, Number(input.cursor ?? 0) || 0);
    const items = catalog.slice(offset, offset + input.maxItems);
    const nextOffset = offset + items.length;
    const complete = nextOffset >= catalog.length;
    return { items, strategy: fetched.strategy, requestedUrl: catalogUrl, finalUrl: page.url, responseHash: hashItems(items), adapterVersion: this.version, nextCursor: complete ? null : String(nextOffset), catalogComplete: complete, metadata: { catalogSurface: "Daraz Mart", discovered: catalog.length, offset, harvested: items.length } };
  },
};
