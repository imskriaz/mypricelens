import { scrapePage } from "../../scraper";
import { bindInventoryItems, hashItems, inferUnit, mapConcurrent, normalizeItem } from "../core/helpers";
import type { HarvestDriver, HarvestedItem } from "../core/types";

export const othobaDriver: HarvestDriver = {
  adapterKey: "othoba",
  version: "2026-09-06.1",
  async harvest(input) {
    const categoryUrl = "https://othoba.com/food-grocery";
    const catalog = await scrapePage(categoryUrl, {
      itemSelector: ".product-wrap.dl-all-product-from-pages",
      selectors: {
        name: ".product-name a",
        url: ".product-name a@href",
        image: "img.prdImg@src",
      },
    });
    const candidates = catalog.items
      .filter((item) => item.name && item.url)
      .map((item) => ({ name: item.name, url: item.url, unit: inferUnit(item.name) }));
    const mapped = candidates.slice(0, input.maxItems).map((candidate) => ({
      target: input.targets.find((target) => target.url === candidate.url),
      url: candidate.url,
    }));
    const failures: string[] = [];
    const found = await mapConcurrent(mapped, 4, async ({ target, url }) => {
      try {
        const page = await scrapePage(url, {
          itemSelector: "[itemtype*='Product'], .product-essential",
          selectors: {
            name: "h1.product-title[itemprop=name], [itemprop=name]",
            price: ".new-price[itemprop=price]@content",
            url: "[itemprop=url]@href",
            availability: "[itemprop=availability]@href",
            image: "[itemprop=image]@src",
          },
        });
        return normalizeItem(page.items[0] ?? {}, page.url, target?.matchKey);
      } catch (error) {
        failures.push(`${target?.matchKey ?? url}: ${error instanceof Error ? error.message : "fetch failed"}`);
        return null;
      }
    });
    const raw = found.filter((item): item is HarvestedItem => Boolean(item));
    const items = bindInventoryItems(raw, input.targets, input.maxItems);
    return {
      items,
      strategy: "HTTP" as const,
      requestedUrl: categoryUrl,
      finalUrl: catalog.url,
      responseHash: hashItems(items),
      adapterVersion: this.version,
      metadata: { discovered: candidates.length, matchedTargets: mapped.length, harvested: items.length, failedTargets: failures.slice(0, 20) },
    };
  },
};
