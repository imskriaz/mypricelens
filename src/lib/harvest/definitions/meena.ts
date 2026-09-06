import { fetchPublicDocument } from "../../scraper";
import { bindInventoryItems, hashItems, parsePrice } from "../core/helpers";
import type { HarvestDriver, HarvestedItem } from "../core/types";

function collectProducts(value: unknown, out: HarvestedItem[]) {
  if (!value || out.length >= 1_000) return;
  if (Array.isArray(value)) {
    for (const item of value) collectProducts(item, out);
    return;
  }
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
      url: `https://meenabazaronline.com/product/${encodeURIComponent(String(slug))}/${encodeURIComponent(String(id))}`,
      price,
      inStock: Number(row.StockQuantity ?? 0) > 0,
      unit: row.Unit ? String(row.Unit) : undefined,
      imageUrl: typeof row.ThumbUrl === "string" ? row.ThumbUrl : typeof row.ImageUrl === "string" ? row.ImageUrl : undefined,
    });
  }
  for (const nested of Object.values(row)) collectProducts(nested, out);
}

export const meenaDriver: HarvestDriver = {
  adapterKey: "meena",
  version: "2026-09-06.1",
  async harvest(input) {
    const url = "https://mbonlineapi.com/api/front/home/section?SubUnitId=2&AreaId=null&ThumbSizeAdd=4xl&ThumbSize=tmd&ProductThumbSize=lg";
    const response = await fetchPublicDocument(url);
    const payload = JSON.parse(response.text) as unknown;
    const raw: HarvestedItem[] = [];
    collectProducts(payload, raw);
    const unique = [...new Map(raw.map((item) => [item.url, item])).values()];
    const items = bindInventoryItems(unique, input.targets, input.maxItems);
    return {
      items,
      strategy: "JSON" as const,
      requestedUrl: url,
      finalUrl: response.url,
      responseHash: hashItems(items),
      adapterVersion: this.version,
      metadata: { discovered: unique.length, matchedTargets: items.length, targets: input.targets.length, httpStatus: 201 },
    };
  },
};
