import * as cheerio from "cheerio";
import { fetchPublicDocument } from "../../scraper";
import { bindInventoryItems, hashItems, normalizeItem } from "../core/helpers";
import type { HarvestDriver, HarvestedItem } from "../core/types";

function collectProducts(value: unknown, pageUrl: string, out: HarvestedItem[]) {
  if (!value || out.length >= 500) return;
  if (Array.isArray(value)) {
    for (const item of value) collectProducts(item, pageUrl, out);
    return;
  }
  if (typeof value !== "object") return;
  const row = value as Record<string, unknown>;
  const normalized = normalizeItem({
    name: String(row.itemTitle ?? row.name ?? ""),
    price: String(row.itemDiscountPrice ?? row.itemPrice ?? row.price ?? ""),
    url: String(row.itemUrl ?? row.productUrl ?? row.url ?? ""),
    image: String(row.itemImg ?? row.image ?? row.imageUrl ?? ""),
    availability: String(row.stock ?? row.availability ?? ""),
  }, pageUrl);
  if (normalized && normalized.url !== pageUrl) out.push(normalized);
  for (const nested of Object.values(row)) collectProducts(nested, pageUrl, out);
}

export const darazDriver: HarvestDriver = {
  adapterKey: "daraz",
  version: "2026-09-06.2",
  async harvest(input) {
    const page = await fetchPublicDocument(input.website);
    const $ = cheerio.load(page.text);
    const raw: HarvestedItem[] = [];
    $("script.J_dynamic_data[type='text/data'], script[type='application/json']").slice(0, 80).each((_, node) => {
      try {
        collectProducts(JSON.parse($(node).text()), page.url, raw);
      } catch { /* unrelated or malformed page JSON */ }
    });
    const unique = [...new Map(raw.map((item) => [item.url, item])).values()];
    const items = bindInventoryItems(unique, input.targets, input.maxItems);
    return {
      items,
      strategy: "HTTP" as const,
      requestedUrl: input.website,
      finalUrl: page.url,
      responseHash: hashItems(items),
      adapterVersion: this.version,
      metadata: { discovered: unique.length, matchedTargets: items.length, targets: input.targets.length },
    };
  },
};
