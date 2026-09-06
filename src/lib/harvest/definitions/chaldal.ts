import { scrapePage, type ScrapeConfig } from "../../scraper";
import {
  hashItems,
  mapConcurrent,
  normalizeItem,
  selectTargetUrls,
  sitemapUrls,
  unitsCompatible,
} from "../core/helpers";
import type { HarvestDriver, HarvestedItem } from "../core/types";

const DETAIL_MAPPING: ScrapeConfig = {
  itemSelector: "article.productDetails",
  selectors: {
    name: "[itemprop=name]",
    price: "[itemprop=price]@content",
    unit: ".nameAndSubtext span",
    url: "[itemprop=url]@href",
    availability: "[itemprop=availability]@href",
    image: "[itemprop=image]@src",
  },
};

export const chaldalDriver: HarvestDriver = {
  adapterKey: "chaldal",
  version: "2026-09-06.1",
  async harvest(input) {
    const discoveryUrl = "https://chaldal.com/sitemap.xml";
    const urls = await sitemapUrls(discoveryUrl);
    const selected = input.targets.length
      ? input.targets.slice(0, input.maxItems).map((target) => ({ target, candidates: selectTargetUrls(target, urls, ["chaldal.com", "www.chaldal.com"]) }))
      : urls.filter((url) => /chaldal\.com\//i.test(url) && !/\/((category|brand|search|sitemap|cart|login|account))(\/|$)/i.test(url)).slice(0, input.maxItems).map((url) => ({ target: undefined, candidates: [url] }));
    const mapped = selected.filter((entry) => entry.candidates.length > 0);
    const failures: string[] = [];
    const found = await mapConcurrent(mapped, 4, async ({ target, candidates }) => {
      for (const url of candidates.slice(0, 4)) {
        try {
          const page = await scrapePage(url, DETAIL_MAPPING);
          const item = normalizeItem(page.items[0] ?? {}, page.url, target?.matchKey);
          if (item && (!target || unitsCompatible(target.unit, item.unit))) return item;
          failures.push(`${target?.matchKey ?? url}: rejected mismatched product at ${url}`);
        } catch (error) {
          failures.push(`${target?.matchKey ?? url}: ${error instanceof Error ? error.message : "fetch failed"}`);
        }
      }
      return null;
    });
    const items = found.filter((item): item is HarvestedItem => Boolean(item));
    return {
      items,
      strategy: "HTTP" as const,
      requestedUrl: discoveryUrl,
      finalUrl: discoveryUrl,
      responseHash: hashItems(items),
      adapterVersion: this.version,
      metadata: { sitemapUrls: urls.length, targets: input.targets.length, mappedTargets: mapped.length, failedTargets: failures.slice(0, 20) },
    };
  },
};
