import { scrapePage, type ScrapeConfig } from "../scraper";
import { scrapeHarvestPage } from "../core/browser";
import {
  hashItems,
  bindItemsToTargets,
  mapConcurrent,
  normalizeItem,
  selectTargetUrls,
  sitemapUrls,
  unitsCompatible,
  parseAdapterConfig,
} from "../core/helpers";
import type { HarvestDriver, HarvestedItem } from "../core/types";

/** Sitemap URLs mix products, categories, brands and utility routes. */
function isLikelyProductUrl(raw: string, hosts: string[]): boolean {
  try {
    const url = new URL(raw);
    if (!hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)) || url.pathname === "/") return false;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length !== 1) return false;
    const slug = parts[0].toLowerCase();
    return !/^(?:category|categories|brand|brands|search|sitemap|cart|login|account|checkout|order|orders|offers|help|about|contact|stores|terms|privacy|blog|t|track|robots)(?:[-_]|$)/i.test(slug);
  } catch {
    return false;
  }
}

function isChallenge(error: unknown): boolean {
  return error instanceof Error && /JS_CHALLENGE|CAPTCHA|ACCESS_DENIED|HTTP 403|HTTP 429/i.test(error.message);
}

type Scraped = { page: Awaited<ReturnType<typeof scrapePage>>; strategy: "HTTP" | "BROWSER" };

async function scrapeChaldal(rawUrl: string, mapping: ScrapeConfig, timeoutMs: number, browserFallback: boolean): Promise<Scraped> {
  if (!browserFallback) return { page: await scrapePage(rawUrl, mapping, timeoutMs), strategy: "HTTP" };
  return scrapeHarvestPage(rawUrl, mapping, timeoutMs, true);
}

export const chaldalDriver: HarvestDriver = {
  adapterKey: "chaldal",
  version: "2026-09-07.2",
  async harvest(input) {
    const config = parseAdapterConfig(input.adapterConfig);
    const discoveryUrl = typeof config.discoveryUrl === "string" && config.discoveryUrl.trim() ? config.discoveryUrl : (() => { throw new Error("DEFINITION_CONFIG: discoveryUrl is required"); })();
    const hosts = Array.isArray(config.hosts) ? config.hosts.filter((value): value is string => typeof value === "string" && Boolean(value.trim())).map((value) => value.toLowerCase().trim()) : [];
    if (!hosts.length) throw new Error("DEFINITION_CONFIG: hosts is required");
    const mapping = config.detailMapping && typeof config.detailMapping === "object" ? config.detailMapping as ScrapeConfig : (() => { throw new Error("DEFINITION_CONFIG: detailMapping is required"); })();
    if (!Object.keys(mapping.selectors ?? {}).length) throw new Error("DEFINITION_CONFIG: detailMapping.selectors is required");
    const browserFallback = config.browserFallback === true;
    const urls = await sitemapUrls(discoveryUrl, input.timeoutMs);

    // Maintenance/challenge HTML has no <loc>. Never advance inventory to a
    // complete empty catalog in that case; the caller records the challenge.
    if (!urls.length) throw new Error("JS_CHALLENGE: Chaldal sitemap returned no URLs (maintenance or browser challenge)");

    const productUrls = [...new Set(urls.filter((url) => isLikelyProductUrl(url, hosts)))];

    const readDetails = async (entries: { target?: (typeof input.targets)[number]; url: string }[]) => {
      const failures: string[] = [];
      let browserCount = 0;
      const found = await mapConcurrent(entries, 4, async ({ target, url }): Promise<HarvestedItem | null> => {
        try {
          const fetched = await scrapeChaldal(url, mapping, input.timeoutMs, browserFallback);
          if (fetched.strategy === "BROWSER") browserCount += 1;
          const item = normalizeItem(fetched.page.items[0] ?? {}, fetched.page.url, target?.matchKey);
          if (!item) return null;
          if (target && !unitsCompatible(target.unit, item.unit)) {
            failures.push(`${target.matchKey}: rejected mismatched unit at ${url}`);
            return null;
          }
          return { ...item, sourceKind: "DETAIL_PAGE" as const, locatorType: "URL_PATTERN" as const, itemLocator: new URL(fetched.page.url).pathname };
        } catch (error) {
          failures.push(`${target?.matchKey ?? url}: ${error instanceof Error ? error.message : "fetch failed"}`);
          return null;
        }
      });
      return { items: found.filter((item): item is HarvestedItem => Boolean(item)), failures, browserCount };
    };

    // Approved products use their existing detail/list links first. This path
    // is bounded and does not scan the entire sitemap for every price refresh.
    if (input.targets.length) {
      const listPages = [...new Set(input.targets.flatMap((target) => target.sources
        .filter((source) => source.kind === "LIST_PAGE" || source.kind === "CATEGORY_PAGE")
        .map((source) => source.url)))];
      const categoryMapping = config.categoryMapping && typeof config.categoryMapping === "object" ? config.categoryMapping as ScrapeConfig : (() => { throw new Error("DEFINITION_CONFIG: categoryMapping is required"); })();
      if (!Object.keys(categoryMapping.selectors ?? {}).length) throw new Error("DEFINITION_CONFIG: categoryMapping.selectors is required");
      const listResults = await mapConcurrent(listPages, 3, async (url) => {
        try {
          const fetched = await scrapeChaldal(url, categoryMapping, input.timeoutMs, browserFallback);
          return fetched.page;
        } catch { return null; }
      });
      const listItems = listResults.flatMap((page) => page?.items.flatMap((raw) => {
        const item = page ? normalizeItem(raw, page.url) : null;
        return item ? [{ ...item, sourceKind: "LIST_PAGE" as const, locatorType: "TEXT" as const, itemLocator: item.shopProductName }] : [];
      }) ?? []);
      const boundListItems = bindItemsToTargets(listItems, input.targets);
      const boundKeys = new Set(boundListItems.map((item) => item.matchKey));
      const selected = input.targets.filter((target) => !boundKeys.has(target.matchKey)).slice(0, input.maxItems)
        .flatMap((target) => selectTargetUrls(target, urls, hosts).slice(0, 4).map((url) => ({ target, url })));
      const result = await readDetails(selected);
      const items = [...boundListItems, ...result.items].slice(0, input.maxItems);
      return {
        items,
        strategy: result.browserCount ? "BROWSER" as const : "HTTP" as const,
        requestedUrl: discoveryUrl,
        finalUrl: discoveryUrl,
        responseHash: hashItems(items),
        adapterVersion: this.version,
        failures: result.failures,
        metadata: { sitemapUrls: urls.length, productUrls: productUrls.length, targets: input.targets.length, mappedTargets: selected.length, browserFallbacks: result.browserCount, failedTargets: result.failures.slice(0, 20) },
      };
    }

    // Full catalog: walk product detail URLs directly. Cursor is a stable
    // numeric offset, so category/marketing pages cannot consume the batch.
    const offset = Math.max(0, Number(input.cursor ?? 0) || 0);
    const batch = productUrls.slice(offset, offset + Math.max(1, input.maxItems)).map((url) => ({ url }));
    const result = await readDetails(batch);
    const challenged = result.failures.some(isChallenge);
    const nextOffset = offset + batch.length;
    const exhausted = nextOffset >= productUrls.length;
    // Retry only challenge/network failures. Stale or non-product sitemap
    // entries (for example retired category slugs returning 404) are safe to
    // consume; holding the cursor on those would retry the same dead URL
    // forever and prevent the real catalog from being reached.
    const nextCursor = challenged ? String(offset) : (exhausted ? null : String(nextOffset));
    return {
      items: result.items,
      strategy: result.browserCount ? "BROWSER" as const : "HTTP" as const,
      requestedUrl: discoveryUrl,
      finalUrl: discoveryUrl,
      responseHash: hashItems(result.items),
      adapterVersion: this.version,
      nextCursor,
      catalogComplete: exhausted && !challenged,
      failures: result.failures,
      metadata: {
        sitemapUrls: urls.length,
        productUrls: productUrls.length,
        offset,
        requested: batch.length,
        harvested: result.items.length,
        skippedNonProducts: Math.max(0, batch.length - result.items.length - result.failures.length),
        browserFallbacks: result.browserCount,
        failedUrls: result.failures.slice(0, 20),
      },
    };
  },
};
