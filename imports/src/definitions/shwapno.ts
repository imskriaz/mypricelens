import * as cheerio from "cheerio";
import { hashItems, inferUnit, mapConcurrent, normalizeItem, parseAdapterConfig, sitemapUrls } from "../core/helpers";
import { fetchHarvestDocument } from "../core/browser";
import type { HarvestDriver, HarvestedItem, KnownListingTarget } from "../core/types";

type ShwapnoAvailability = { inStock: boolean; evidence: string };

function classifyAvailability(value: string): boolean | null {
  const normalized = value.toLowerCase().replace(/[^a-z]/g, "");
  if (["instock", "available", "limitedavailability"].includes(normalized)) return true;
  if (["outofstock", "unavailable", "soldout", "discontinued", "backorder", "preorder"].includes(normalized)) return false;
  return null;
}

export function parseShwapnoAvailability(pageText: string): ShwapnoAvailability {
  const signals: { field: string; value: string; inStock: boolean }[] = [];
  const patterns = [
    { field: "stockAvailability", expression: /\\?"stockAvailability\\?"\s*:\s*\\?"([^"\\]+)(?:\\?"|,|})/gi },
    { field: "availability", expression: /\\?"availability\\?"\s*:\s*\\?"https?:\\?\/\\?\/schema\.org\\?\/(InStock|OutOfStock|LimitedAvailability|SoldOut|Discontinued|BackOrder|PreOrder)(?:\\?"|,|})/gi },
    { field: "stock", expression: /\\?"stock\\?"\s*:\s*\\?"(InStock|OutOfStock|Available|Unavailable|SoldOut)(?:\\?"|,|})/gi },
  ] as const;

  for (const { field, expression } of patterns) {
    for (const match of pageText.matchAll(expression)) {
      const value = match[1].trim();
      const inStock = classifyAvailability(value);
      if (inStock !== null) signals.push({ field, value, inStock });
    }
  }

  if (!signals.length) return { inStock: false, evidence: "unknown:no-product-stock-signal" };
  const unavailable = signals.find((signal) => !signal.inStock);
  const available = signals.find((signal) => signal.inStock);
  if (unavailable && available) {
    return { inStock: false, evidence: `conflict:${available.field}=${available.value};${unavailable.field}=${unavailable.value}` };
  }
  const selected = unavailable ?? available!;
  return { inStock: selected.inStock, evidence: `${selected.field}=${selected.value}` };
}

async function readProduct(url: string, target: KnownListingTarget | undefined, timeoutMs: number, browserFallback: boolean): Promise<{ item: HarvestedItem; strategy: "HTTP" | "BROWSER" } | null> {
  const fetched = await fetchHarvestDocument(url, timeoutMs, browserFallback);
  const page = fetched.document;
  const $ = cheerio.load(page.text);
  const name = $("h1").first().text().replace(/\s+/g, " ").trim() || $("title").text().split(" at Shwapno")[0].replace(/^Shop\s+/i, "").trim();
  const price = page.text.match(/\\?"priceValue\\?"\s*:\s*([0-9.]+)/i)?.[1]
    ?? page.text.match(/\\?"price\\?"\s*:\s*\{\\?"price\\?"\s*:\s*\\?"[^0-9]*([0-9,.]+)/i)?.[1]
    ?? "";
  const image = page.text.match(/\\?"(?:fullSizeImageUrl|imageUrl)\\?"\s*:\s*\\?"([^"\\]+)/i)?.[1]?.replace(/\\u0026/g, "&") ?? "";
  const availability = parseShwapnoAvailability(page.text);
  const item = normalizeItem({ name, price, image, url: page.url, availability: availability.evidence, unit: inferUnit(name) ?? "" }, page.url, target?.matchKey);
  if (item) item.inStock = availability.inStock;
  return item ? { item: { ...item, sourceKind: "DETAIL_PAGE", locatorType: "URL_PATTERN", itemLocator: new URL(page.url).pathname }, strategy: fetched.strategy } : null;
}

export const shwapnoDriver: HarvestDriver = {
  adapterKey: "shwapno",
  version: "2026-09-07.1",
  async harvest(input) {
    const config = parseAdapterConfig(input.adapterConfig);
    const browserFallback = config.browserFallback === true;
    const hosts = Array.isArray(config.hosts) ? config.hosts.filter((value): value is string => typeof value === "string" && Boolean(value.trim())).map((value) => value.toLowerCase().trim()) : [];
    if (!hosts.length) throw new Error("DEFINITION_CONFIG: hosts is required");
    if (input.targets.length) {
      const failures: string[] = [];
      const candidates = input.targets.slice(0, input.maxItems).flatMap((target) => {
        const detail = [target.url, ...target.sources.filter((source) => source.kind === "DETAIL_PAGE").map((source) => source.url)].find((url) => {
          try { return Boolean(url && hosts.some((host) => new URL(url).hostname === host || new URL(url).hostname.endsWith(`.${host}`)) && new URL(url).pathname !== "/"); } catch { return false; }
        });
        return detail ? [{ target, url: detail }] : [];
      });
      const found = await mapConcurrent(candidates, 10, async ({ target, url }) => {
        try { return await readProduct(url, target, input.timeoutMs, browserFallback); } catch (error) { failures.push(`${target.matchKey}: ${error instanceof Error ? error.message : "fetch failed"}`); return null; }
      });
      const harvested = found.filter((value): value is NonNullable<typeof value> => Boolean(value));
      const items = harvested.map((value) => value.item);
      return { items, strategy: harvested.some((value) => value.strategy === "BROWSER") ? "BROWSER" : "HTTP", requestedUrl: input.website, responseHash: hashItems(items), adapterVersion: this.version, failures, metadata: { targets: input.targets.length, fetched: candidates.length, failedTargets: failures.slice(0, 20) } };
    }

    const sitemapUrl = typeof config.productSitemapUrl === "string" && config.productSitemapUrl.trim() ? config.productSitemapUrl : (() => { throw new Error("DEFINITION_CONFIG: productSitemapUrl is required"); })();
    const urls = await sitemapUrls(sitemapUrl, input.timeoutMs);
    const offset = Math.max(0, Number(input.cursor ?? 0) || 0);
    const batch = urls.slice(offset, offset + input.maxItems);
    const failures: string[] = [];
    const found = await mapConcurrent(batch, 10, async (url) => {
      try { return await readProduct(url, undefined, input.timeoutMs, browserFallback); } catch (error) { failures.push(`${url}: ${error instanceof Error ? error.message : "fetch failed"}`); return null; }
    });
    const harvested = found.filter((value): value is NonNullable<typeof value> => Boolean(value));
    const items = harvested.map((value) => value.item);
    const nextOffset = offset + batch.length;
    return {
      items,
      strategy: harvested.some((value) => value.strategy === "BROWSER") ? "BROWSER" : "HTTP",
      requestedUrl: sitemapUrl,
      finalUrl: sitemapUrl,
      responseHash: hashItems(items),
      adapterVersion: this.version,
      nextCursor: nextOffset < urls.length ? String(nextOffset) : null,
      catalogComplete: nextOffset >= urls.length,
      failures,
      metadata: { sitemapProducts: urls.length, offset, requested: batch.length, harvested: items.length },
    };
  },
};
