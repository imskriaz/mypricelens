import { scrapePage } from "../../scraper";
import { bindInventoryItems, hashItems, normalizeItem } from "../core/helpers";
import type { HarvestDriver, HarvestedItem } from "../core/types";

export const shwapnoDriver: HarvestDriver = {
  adapterKey: "shwapno",
  version: "2026-09-06.1",
  async harvest(input) {
    const page = await scrapePage(input.website, {
      itemSelector: ".product-box",
      selectors: {
        name: ".product-box-title a",
        price: ".product-price .active-price",
        url: ".product-box-title a@href",
        image: ".product-box-gallery img@src",
        availability: ".product-box-delivery-info",
      },
    });
    const raw = page.items.map((item) => normalizeItem(item, page.url)).filter((item): item is HarvestedItem => Boolean(item));
    const items = bindInventoryItems(raw, input.targets, input.maxItems);
    return {
      items,
      strategy: "HTTP" as const,
      requestedUrl: input.website,
      finalUrl: page.url,
      responseHash: hashItems(items),
      adapterVersion: this.version,
      metadata: { discovered: raw.length, matchedTargets: items.length, targets: input.targets.length, note: "Zero prices are rejected; location-sensitive pages never publish a zero fallback." },
    };
  },
};
