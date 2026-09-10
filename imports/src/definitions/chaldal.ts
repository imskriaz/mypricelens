import { fetchPublicDocument } from "../scraper";
import { hashItems, mapConcurrent, normalizeItem, parseAdapterConfig, unitsCompatible } from "../core/helpers";
import type { HarvestDriver, HarvestedItem, KnownListingTarget } from "../core/types";

const ASYNC_STATE_PREFIX = "window.__reactAsyncStatePacket=";
const DEFAULT_CATEGORY_URLS = [
  "https://chaldal.com/flour",
  "https://chaldal.com/oil",
  "https://chaldal.com/dal-or-lentil",
  "https://chaldal.com/fresh-vegetable",
  "https://chaldal.com/fresh-fruit",
  "https://chaldal.com/milk",
  "https://chaldal.com/eggs",
  "https://chaldal.com/meat-fish",
  "https://chaldal.com/beverages",
  "https://chaldal.com/cleaning",
  "https://chaldal.com/personal-care",
] as const;

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
}

/** Chaldal serializes .NET decimals as four integer fields. */
function decimalValue(value: unknown): number {
  if (typeof value === "number") return value;
  const source = record(value);
  if (!source) return Number.NaN;
  const lo = Number(source.Lo);
  const mid = Number(source.Mid);
  const hi = Number(source.Hi);
  const signScale = Number(source.SignScale);
  if (![lo, mid, hi, signScale].every(Number.isInteger)) return Number.NaN;
  const magnitude = (BigInt(hi >>> 0) << 64n) + (BigInt(mid >>> 0) << 32n) + BigInt(lo >>> 0);
  const scale = Math.abs(signScale);
  if (scale > 28) return Number.NaN;
  const parsed = Number(magnitude) / 10 ** scale;
  return signScale < 0 ? -parsed : parsed;
}

function asyncState(html: string): unknown | null {
  const start = html.indexOf(ASYNC_STATE_PREFIX);
  if (start < 0) return null;
  const valueStart = start + ASYNC_STATE_PREFIX.length;
  const end = html.indexOf("</script>", valueStart);
  if (end < 0) return null;
  try { return JSON.parse(html.slice(valueStart, end).trim().replace(/;$/, "")); }
  catch { return null; }
}

function productRecords(value: unknown): JsonRecord[] {
  const products: JsonRecord[] = [];
  const seen = new Set<string>();
  const visit = (nested: unknown) => {
    if (Array.isArray(nested)) { nested.forEach(visit); return; }
    const node = record(nested);
    if (!node) return;
    if (node.ProductVariantId != null && typeof node.Name === "string" && (node.Price != null || node.DiscountedPrice != null)) {
      const key = String(node.ProductVariantId);
      if (!seen.has(key)) { seen.add(key); products.push(node); }
      return;
    }
    Object.values(node).forEach(visit);
  };
  visit(value);
  return products;
}

function hasStock(row: JsonRecord): boolean {
  if (row.BlockSale === true) return false;
  const availability = Array.isArray(row.ProductAvailabilityForSelectedWarehouse)
    ? row.ProductAvailabilityForSelectedWarehouse
    : [];
  if (availability.some((entry) => Number(record(entry)?.Quantity ?? 0) > 0)) return true;
  return Number(row.BaseProductQuantity ?? 0) > 0;
}

function mapProduct(row: JsonRecord, pageUrl: string): HarvestedItem | null {
  const slug = typeof row.Slug === "string" ? row.Slug.trim() : "";
  const name = typeof row.Name === "string" ? row.Name.trim() : "";
  const price = decimalValue(row.DiscountedPrice) || decimalValue(row.Price);
  if (!slug || !name || !Number.isFinite(price) || price <= 0) return null;
  const picture = Array.isArray(row.PictureUrls) ? row.PictureUrls.find((value): value is string => typeof value === "string") : undefined;
  const url = new URL(`/${slug.replace(/^\/+/, "")}`, pageUrl).toString();
  const item = normalizeItem({
    name,
    price: String(price),
    unit: typeof row.SubText === "string" ? row.SubText : "",
    url,
    image: picture ?? "",
    availability: hasStock(row) ? "in stock" : "out of stock",
    description: typeof row.LongDescription === "string" ? row.LongDescription : "",
    sku: String(row.ProductVariantId),
  }, pageUrl, slug);
  if (!item) return null;
  return {
    ...item,
    sourceKind: "DETAIL_PAGE",
    locatorType: "PRODUCT_ID",
    itemLocator: String(row.ProductVariantId),
    rawMeta: {
      productVariantId: row.ProductVariantId,
      baseProductVariantId: row.BaseProductVariantId ?? null,
      categoryIds: row.AllRecursiveCategoryIds ?? row.AllCategoryIds ?? [],
      countryOriginCode: row.CountryOriginCode ?? null,
    },
  };
}

async function readPage(url: string, timeoutMs: number): Promise<HarvestedItem[]> {
  const fetched = await fetchPublicDocument(url, timeoutMs);
  const state = asyncState(fetched.text);
  if (!state) throw new Error("CHALDAL_STATE: page did not contain the public product-state packet");
  return productRecords(state).map((row) => mapProduct(row, fetched.url)).filter((item): item is HarvestedItem => Boolean(item));
}

function targetItem(items: HarvestedItem[], target: KnownListingTarget): HarvestedItem | null {
  const locators = new Set(target.sources.map((source) => source.itemLocator).filter(Boolean));
  const targetUrls = new Set([target.url, ...target.sources.map((source) => source.url)].filter(Boolean).map((raw) => {
    try { return new URL(raw!).pathname.replace(/\/$/, ""); } catch { return ""; }
  }));
  return items.find((item) => item.itemLocator && locators.has(item.itemLocator))
    ?? items.find((item) => item.url && targetUrls.has(new URL(item.url).pathname.replace(/\/$/, "")))
    ?? (items.length === 1 ? items[0] : null);
}

export const chaldalDriver: HarvestDriver = {
  adapterKey: "chaldal",
  version: "2026-09-09.1",
  async harvest(input) {
    const config = parseAdapterConfig(input.adapterConfig);
    const configured = Array.isArray(config.categoryUrls)
      ? config.categoryUrls.filter((value): value is string => typeof value === "string" && /^https:\/\//.test(value))
      : [];
    const categoryUrls = configured.length ? [...new Set(configured)] : [...DEFAULT_CATEGORY_URLS];

    if (input.targets.length) {
      const failures: string[] = [];
      const found = await mapConcurrent(input.targets.slice(0, input.maxItems), 4, async (target) => {
        const urls = [...new Set([target.url, ...target.sources.map((source) => source.url)].filter((value): value is string => Boolean(value)))];
        for (const url of urls) {
          try {
            const item = targetItem(await readPage(url, input.timeoutMs), target);
            if (!item) continue;
            if (!unitsCompatible(target.unit, item.unit)) {
              failures.push(`${target.matchKey}: rejected mismatched unit at ${url}`);
              return null;
            }
            return { ...item, matchKey: target.matchKey };
          } catch (error) {
            failures.push(`${target.matchKey}: ${error instanceof Error ? error.message : "fetch failed"}`);
          }
        }
        return null;
      });
      const items = found.filter((item): item is HarvestedItem => Boolean(item));
      return {
        items,
        strategy: "HTTP",
        requestedUrl: input.website,
        finalUrl: input.website,
        responseHash: hashItems(items),
        adapterVersion: this.version,
        failures,
        metadata: { targets: input.targets.length, harvested: items.length, failedTargets: failures.slice(0, 20) },
      };
    }

    const offset = Math.max(0, Number(input.cursor ?? 0) || 0);
    const batchUrls = categoryUrls.slice(offset, offset + 3);
    const failures: string[] = [];
    const pages = await mapConcurrent(batchUrls, 3, async (url) => {
      try { return await readPage(url, input.timeoutMs); }
      catch (error) { failures.push(`${url}: ${error instanceof Error ? error.message : "fetch failed"}`); return []; }
    });
    const unique = new Map<string, HarvestedItem>();
    for (const item of pages.flat()) unique.set(item.itemLocator ?? item.matchKey, item);
    const items = [...unique.values()].slice(0, input.maxItems);
    const nextOffset = offset + batchUrls.length;
    const exhausted = nextOffset >= categoryUrls.length;
    return {
      items,
      strategy: "HTTP",
      requestedUrl: batchUrls[0] ?? input.website,
      finalUrl: batchUrls.at(-1) ?? input.website,
      responseHash: hashItems(items),
      adapterVersion: this.version,
      nextCursor: exhausted ? null : String(nextOffset),
      catalogComplete: exhausted,
      failures,
      metadata: { categoryUrls: categoryUrls.length, offset, requested: batchUrls.length, harvested: items.length, failedUrls: failures.slice(0, 20) },
    };
  },
};
