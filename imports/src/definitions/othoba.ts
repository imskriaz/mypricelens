import { scrapePage } from "../scraper";
import { hashItems, inferUnit, mapConcurrent, normalizeItem, parseAdapterConfig } from "../core/helpers";
import type { HarvestDriver, HarvestedItem } from "../core/types";

export const othobaDriver: HarvestDriver = {
  adapterKey: "othoba",
  version: "2026-09-06.1",
  async harvest(input) {
    const config = parseAdapterConfig(input.adapterConfig);
    const categoryUrl = typeof config.categoryUrl === "string" && config.categoryUrl.trim() ? config.categoryUrl : (() => { throw new Error("DEFINITION_CONFIG: categoryUrl is required"); })();
    const hosts = Array.isArray(config.hosts) ? config.hosts.filter((value): value is string => typeof value === "string" && Boolean(value.trim())).map((value) => value.toLowerCase().trim()) : [];
    if (!hosts.length) throw new Error("DEFINITION_CONFIG: hosts is required");
    const categorySelectors = config.categorySelectors && typeof config.categorySelectors === "object" ? config.categorySelectors as Record<string, string> : (() => { throw new Error("DEFINITION_CONFIG: categorySelectors is required"); })();
    const detailSelectors = config.detailSelectors && typeof config.detailSelectors === "object" ? config.detailSelectors as Record<string, string> : (() => { throw new Error("DEFINITION_CONFIG: detailSelectors is required"); })();
    const harvestDetails = async (entries: { target?: (typeof input.targets)[number]; url: string }[]) => {
      const failures: string[] = [];
      const found = await mapConcurrent(entries, 4, async ({ target, url }): Promise<HarvestedItem | null> => {
        try {
          const page = await scrapePage(url, { itemSelector: "[itemtype*='Product'], .product-essential", selectors: detailSelectors }, input.timeoutMs);
          const item = normalizeItem(page.items[0] ?? {}, page.url, target?.matchKey);
          return item ? { ...item, sourceKind: "DETAIL_PAGE" as const, locatorType: "URL_PATTERN" as const, itemLocator: new URL(page.url).pathname } : null;
        } catch (error) {
          failures.push(`${target?.matchKey ?? url}: ${error instanceof Error ? error.message : "fetch failed"}`);
          return null;
        }
      });
      return { items: found.filter((item): item is HarvestedItem => Boolean(item)), failures };
    };
    if (input.targets.length) {
      const entries = input.targets.slice(0, input.maxItems).flatMap((target) => {
        const url = [target.url, ...target.sources.filter((source) => source.kind === "DETAIL_PAGE").map((source) => source.url)]
          .find((candidate) => { try { const url = candidate ? new URL(candidate) : null; return Boolean(url && hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)) && url.pathname !== "/"); } catch { return false; } });
        return url ? [{ target, url }] : [];
      });
      const result = await harvestDetails(entries);
      return { items: result.items, strategy: "HTTP" as const, requestedUrl: categoryUrl, responseHash: hashItems(result.items), adapterVersion: this.version, failures: result.failures, metadata: { targets: input.targets.length, mappedTargets: entries.length, harvested: result.items.length, failedTargets: result.failures.slice(0, 20) } };
    }
    const pageCount = Math.max(1, Math.min(100, Number(config.pageCount ?? 5) || 5));
    const [rawPage, rawOffset] = String(input.cursor ?? "1:0").split(":");
    const pageNumber = Math.max(1, Math.min(pageCount, Number(rawPage) || 1));
    const offset = Math.max(0, Number(rawOffset) || 0);
    const pageUrl = pageNumber === 1 ? categoryUrl : `${categoryUrl}${categoryUrl.includes("?") ? "&" : "?"}pagenumber=${pageNumber}`;
    const catalogPage = await scrapePage(pageUrl, { itemSelector: ".product-wrap.dl-all-product-from-pages", selectors: categorySelectors }, input.timeoutMs);
    const candidates = catalogPage.items
      .filter((item) => item.name && item.url)
      .map((item) => ({ name: item.name, url: item.url, unit: inferUnit(item.name) }));
    const uniqueCandidates = [...new Map(candidates.map((candidate) => [candidate.url, candidate])).values()];
    const batch = uniqueCandidates.slice(offset, offset + input.maxItems).map(({ url }) => ({ url }));
    const result = await harvestDetails(batch);
    const nextOffset = offset + batch.length;
    const pageDone = nextOffset >= uniqueCandidates.length;
    const nextPage = pageDone ? pageNumber + 1 : pageNumber;
    const complete = nextPage > pageCount;
    return {
      items: result.items,
      strategy: "HTTP" as const,
      requestedUrl: categoryUrl,
      finalUrl: catalogPage.url,
      responseHash: hashItems(result.items),
      adapterVersion: this.version,
      nextCursor: complete ? null : `${nextPage}:${pageDone ? 0 : nextOffset}`,
      catalogComplete: complete,
      failures: result.failures,
      metadata: { discovered: uniqueCandidates.length, catalogPages: pageCount, pageNumber, offset, requested: batch.length, harvested: result.items.length, failedTargets: result.failures.slice(0, 20) },
    };
  },
};
