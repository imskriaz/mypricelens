import { fetchPublicDocument, fetchPublicJson } from "../scraper";
import { hashItems, mapConcurrent, parseAdapterConfig, parsePrice } from "../core/helpers";
import type { HarvestDriver, HarvestedItem, KnownListingTarget } from "../core/types";

function collectProducts(value: unknown, out: HarvestedItem[], productBaseUrl: string) {
  if (!value || out.length >= 1_000) return;
  if (Array.isArray(value)) { for (const item of value) collectProducts(item, out, productBaseUrl); return; }
  if (typeof value !== "object") return;
  const row = value as Record<string, unknown>;
  const id = row.ItemId;
  const slug = row.ItemSlug;
  const name = row.ItemDisplayName;
  const price = parsePrice(row.DiscountSalesPrice) || parsePrice(row.UnitSalesPrice);
  if (id != null && slug && name && price > 0) {
    out.push({
      matchKey: String(slug),
      shopProductName: String(name),
      url: `${productBaseUrl}/product/${encodeURIComponent(String(slug))}/${encodeURIComponent(String(id))}`,
      price,
      inStock: Number(row.StockQuantity ?? 0) > 0,
      unit: row.Unit ? String(row.Unit) : undefined,
      brand: row.ItemBrandName ? String(row.ItemBrandName) : undefined,
      imageUrl: typeof row.ThumbUrl === "string" ? row.ThumbUrl : typeof row.ImageUrl === "string" ? row.ImageUrl : undefined,
      sourceKind: "API_ENDPOINT",
      locatorType: "PRODUCT_ID",
      itemLocator: String(id),
      description: row.Description ? String(row.Description) : undefined,
      rawMeta: { itemId: id, itemSlug: slug, categoryId: row.ItemCategoryId ?? null, source: "meena-api" },
    });
  }
  for (const nested of Object.values(row)) collectProducts(nested, out, productBaseUrl);
}

function targetApiUrl(target: KnownListingTarget, apiBase: string, subUnitId: number): string | null {
  const urls = [target.url, ...target.sources.map((source) => source.url)].filter(Boolean) as string[];
  for (const raw of urls) {
    try {
      const match = new URL(raw).pathname.match(/^\/product\/([^/]+)\/([^/]+)/i);
      if (match) return `${apiBase}/products/${encodeURIComponent(match[2])}/${encodeURIComponent(match[1])}?SubUnitId=${subUnitId}&AreaId=null`;
    } catch { /* try another source */ }
  }
  return null;
}

export const meenaDriver: HarvestDriver = {
  adapterKey: "meena",
  version: "2026-09-07.1",
  async harvest(input) {
    const config = parseAdapterConfig(input.adapterConfig);
    const apiBase = typeof config.apiBase === "string" && config.apiBase.trim() ? config.apiBase.replace(/\/$/, "") : (() => { throw new Error("DEFINITION_CONFIG: apiBase is required"); })();
    const productBaseUrl = typeof config.productBaseUrl === "string" && config.productBaseUrl.trim() ? config.productBaseUrl.replace(/\/$/, "") : (() => { throw new Error("DEFINITION_CONFIG: productBaseUrl is required"); })();
    const subUnitId = Math.max(1, Number(config.subUnitId) || 0);
    if (!subUnitId) throw new Error("DEFINITION_CONFIG: subUnitId is required");
    if (input.targets.length) {
      const failures: string[] = [];
      const found = await mapConcurrent(input.targets.slice(0, input.maxItems), 6, async (target) => {
        const url = targetApiUrl(target, apiBase, subUnitId);
        if (!url) return null;
        try {
          const response = await fetchPublicDocument(url, input.timeoutMs);
          const raw: HarvestedItem[] = [];
          collectProducts(JSON.parse(response.text), raw, productBaseUrl);
          return raw[0] ? { ...raw[0], matchKey: target.matchKey } : null;
        } catch (error) { failures.push(`${target.matchKey}: ${error instanceof Error ? error.message : "fetch failed"}`); return null; }
      });
      const items = found.filter((item): item is HarvestedItem => Boolean(item));
      return { items, strategy: "JSON", requestedUrl: apiBase, responseHash: hashItems(items), adapterVersion: this.version, failures, metadata: { targets: input.targets.length, harvested: items.length, failedTargets: failures.slice(0, 20) } };
    }

    const categoriesUrl = typeof config.categoriesUrl === "string" && config.categoriesUrl.trim() ? config.categoriesUrl : (() => { throw new Error("DEFINITION_CONFIG: categoriesUrl is required"); })();
    const categoriesDocument = await fetchPublicDocument(categoriesUrl, input.timeoutMs);
    const categoriesPayload = JSON.parse(categoriesDocument.text) as { data?: Array<{ ItemCategoryId?: number; CategorySlug?: string }> };
    const categories = (categoriesPayload.data ?? []).filter((category) => category.ItemCategoryId != null && category.CategorySlug);
    const [rawCategoryIndex, rawStart] = String(input.cursor ?? "0:1").split(":");
    const categoryIndex = Math.max(0, Number(rawCategoryIndex) || 0);
    const start = Math.max(1, Number(rawStart) || 1);
    const category = categories[categoryIndex];
    if (!category) return { items: [], strategy: "JSON", requestedUrl: categoriesUrl, responseHash: hashItems([]), adapterVersion: this.version, catalogComplete: true, metadata: { categories: categories.length, categoryIndex } };
    const pageSize = Math.max(1, Math.min(500, input.maxItems));
    const endpoint = `${apiBase}/product/category/${encodeURIComponent(category.CategorySlug!)}`;
    const response = await fetchPublicJson(endpoint, { StartSl: start, NoOfItem: pageSize, SearchSlug: category.CategorySlug, CategoryId: [category.ItemCategoryId], ThumbSize: "lg", SubUnitId: subUnitId, AreaId: null, BrandId: [], SearchType: "C", SubCategoryId: [] }, input.timeoutMs);
    const categoryRows = ((response.value as { data?: { Category?: unknown[] } })?.data?.Category ?? []);
    const raw: HarvestedItem[] = [];
    collectProducts(categoryRows, raw, productBaseUrl);
    const items = [...new Map(raw.map((item) => [item.url, item])).values()].slice(0, pageSize);
    const total = Number(((response.value as { data?: { Category?: Array<{ TotalItem?: number }> } })?.data?.Category?.[0]?.TotalItem) ?? items.length);
    const returned = categoryRows.length;
    const categoryDone = start - 1 + returned >= total || returned < pageSize;
    const nextCategory = categoryDone ? categoryIndex + 1 : categoryIndex;
    const nextStart = categoryDone ? 1 : start + returned;
    const complete = nextCategory >= categories.length;
    return {
      items,
      strategy: "JSON",
      requestedUrl: endpoint,
      finalUrl: response.url,
      responseHash: hashItems(items),
      adapterVersion: this.version,
      nextCursor: complete ? null : `${nextCategory}:${nextStart}`,
      catalogComplete: complete,
      metadata: { categories: categories.length, categoryIndex, category: category.CategorySlug, start, total, returned, harvested: items.length },
    };
  },
};
