import { hashItems, inferUnit, mapConcurrent, normalizeItem, parseAdapterConfig, sitemapUrls } from "../core/helpers";
import { scrapeHarvestPage } from "../core/browser";
import { harvestConfiguredApi, parseJsonApiConfig } from "../core/json-api";
import type { HarvestDriver, HarvestedItem, ShopAdapterInput } from "../core/types";
import type { ScrapeConfig } from "../scraper";

/**
 * Configuration-driven driver for retail sites that expose normal HTML,
 * JSON-LD product pages, or a public sitemap.  Site definitions own the URLs,
 * selectors, and browser policy; this shared code only supplies bounded,
 * challenge-aware execution and provenance fields.
 */
export type RetailDefaults = {
  adapterKey: string;
  version: string;
};

function hostAllowed(raw: string, hosts: string[]): boolean {
  try {
    const hostname = new URL(raw).hostname.toLowerCase();
    return hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`));
  } catch { return false; }
}

function configObject(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
}

function selectorConfig(value: unknown): ScrapeConfig {
  const object = configObject(value);
  const selectors = configObject(object.selectors);
  return {
    itemSelector: typeof object.itemSelector === "string" ? object.itemSelector : undefined,
    selectors: Object.fromEntries(Object.entries(selectors).filter(([, v]) => typeof v === "string")) as Record<string, string>,
  };
}

function requiredString(config: Record<string, unknown>, key: string): string {
  const value = config[key];
  if (typeof value !== "string" || !value.trim()) throw new Error(`DEFINITION_CONFIG: ${key} is required`);
  return value.trim();
}

function configuredHosts(config: Record<string, unknown>): string[] {
  if (!Array.isArray(config.hosts)) throw new Error("DEFINITION_CONFIG: hosts is required");
  const hosts = config.hosts.filter((value): value is string => typeof value === "string" && Boolean(value.trim())).map((value) => value.toLowerCase().trim());
  if (!hosts.length) throw new Error("DEFINITION_CONFIG: hosts must contain at least one host");
  return hosts;
}

function retryableFailure(message: string): boolean {
  return /JS_CHALLENGE|CAPTCHA|ACCESS_DENIED|HTTP 403|HTTP 429|timed out|timeout|DNS|private network|redirect/i.test(message);
}

async function readDetail(
  url: string,
  input: ShopAdapterInput,
  mapping: ScrapeConfig,
  allowBrowser: boolean,
  matchKey?: string,
  sessionKey?: string,
  fallbackOnAccessDenied = false,
): Promise<{ item: HarvestedItem; strategy: "HTTP" | "BROWSER" } | null> {
  const fetched = await scrapeHarvestPage(url, mapping, input.timeoutMs, allowBrowser, { sessionKey, discoverApi: false, fallbackOnAccessDenied });
  const normalized = normalizeItem(fetched.page.items[0] ?? {}, fetched.page.url, matchKey);
  if (!normalized) return null;
  return {
    item: {
      ...normalized,
      unit: normalized.unit ?? inferUnit(normalized.shopProductName),
      sourceKind: "DETAIL_PAGE",
      locatorType: "URL_PATTERN",
      itemLocator: new URL(fetched.page.url).pathname,
    },
    strategy: fetched.strategy,
  };
}

export function createRetailDriver(defaults: RetailDefaults): HarvestDriver {
  return {
    adapterKey: defaults.adapterKey,
    version: defaults.version,
    async harvest(input) {
      const config = parseAdapterConfig(input.adapterConfig);
      const hosts = configuredHosts(config);
      const allowBrowser = config.browserFallback === true;
      const fallbackOnAccessDenied = config.browserFallbackOnAccessDenied === true;
      const sessionKey = input.id ?? input.key;
      const failures: string[] = [];
      let browserCount = 0;

      // Fast path for an explicitly approved provider endpoint. URL, method,
      // headers, body template, JSON paths, pagination, and session policy are
      // database-owned. Cookie material remains local to the worker.
      const api = parseJsonApiConfig(config.api);
      if (api && !input.targets.length) {
        return { ...(await harvestConfiguredApi(api, input, hosts)), adapterVersion: this.version };
      }

      const apiDetail = parseJsonApiConfig(config.apiDetail);

      const targets = input.targets.slice(0, input.maxItems).flatMap((target) => {
        const urls = [target.url, ...target.sources.filter((source) => source.kind === "DETAIL_PAGE" || source.kind === "API_ENDPOINT").map((source) => source.url)]
          .filter((url): url is string => typeof url === "string" && hostAllowed(url, hosts));
        return urls[0] || apiDetail ? [{ target, url: urls[0] ?? "" }] : [];
      });
      if (input.targets.length) {
        const detailMapping = selectorConfig(config.detailMapping);
        if (!apiDetail && !Object.keys(detailMapping.selectors).length) throw new Error("DEFINITION_CONFIG: detailMapping.selectors is required for product refresh");
        const values = await mapConcurrent(targets, 4, async ({ target, url }) => {
          try {
            if (apiDetail) {
              const apiSource = target.sources.find((source) => source.kind === "API_ENDPOINT");
              const apiResult = await harvestConfiguredApi(apiDetail, { ...input, targets: [], maxItems: 1 }, hosts, { itemLocator: apiSource?.itemLocator ?? target.matchKey, matchKey: target.matchKey, sourceUrl: apiSource?.url ?? url });
              const item = apiResult.items[0];
              return item ? { ...item, matchKey: target.matchKey } : null;
            }
            const result = await readDetail(url, input, detailMapping, allowBrowser, target.matchKey, sessionKey, fallbackOnAccessDenied);
            if (result?.strategy === "BROWSER") browserCount += 1;
            return result?.item ?? null;
          } catch (error) {
            failures.push(`${target.matchKey}: ${error instanceof Error ? error.message : "fetch failed"}`);
            return null;
          }
        });
        const items = values.filter((item): item is HarvestedItem => Boolean(item));
        return {
          items, strategy: apiDetail ? "JSON" : browserCount ? "BROWSER" : "HTTP", requestedUrl: apiDetail?.url ?? String(config.discoveryUrl ?? input.website),
          responseHash: hashItems(items), adapterVersion: this.version, failures,
          metadata: { targets: input.targets.length, mappedTargets: targets.length, harvested: items.length, browserFallbacks: browserCount, failedTargets: failures.slice(0, 20) },
        };
      }

      const discoveryUrl = requiredString(config, "discoveryUrl");
      const discovery = config.discovery === "category" ? "category" : config.discovery === "sitemap" ? "sitemap" : (() => { throw new Error("DEFINITION_CONFIG: discovery must be sitemap or category"); })();
      const detailMapping = selectorConfig(config.detailMapping);
      if (!Object.keys(detailMapping.selectors).length) throw new Error("DEFINITION_CONFIG: detailMapping.selectors is required for catalog discovery");
      let detailPathPattern: RegExp | undefined;
      if (typeof config.detailPathPattern === "string" && config.detailPathPattern.trim()) {
        try { detailPathPattern = new RegExp(config.detailPathPattern, "i"); } catch { throw new Error("DEFINITION_CONFIG: detailPathPattern is invalid"); }
      }

      if (discovery === "sitemap") {
        const urls = await sitemapUrls(discoveryUrl, input.timeoutMs);
        const candidates = [...new Set(urls.filter((url) => hostAllowed(url, hosts) && (!detailPathPattern || detailPathPattern.test(new URL(url).pathname))))];
        if (!candidates.length) throw new Error("EMPTY_CATALOG: sitemap contained no product URLs matching the definition");
        const offset = Math.max(0, Number(input.cursor ?? 0) || 0);
        const batch = candidates.slice(offset, offset + Math.max(1, input.maxItems));
        const values = await mapConcurrent(batch, 4, async (url) => {
          try {
            const result = await readDetail(url, input, detailMapping, allowBrowser, undefined, sessionKey, fallbackOnAccessDenied);
            if (result?.strategy === "BROWSER") browserCount += 1;
            if (!result) failures.push(`${url}: product fields were not parseable`);
            return result?.item ?? null;
          } catch (error) { failures.push(`${url}: ${error instanceof Error ? error.message : "fetch failed"}`); return null; }
        });
        const items = values.filter((item): item is HarvestedItem => Boolean(item));
        const nextOffset = offset + batch.length;
        const hasRetryable = failures.some(retryableFailure);
        const complete = nextOffset >= candidates.length && !hasRetryable;
        return {
          items, strategy: browserCount ? "BROWSER" : "HTTP", requestedUrl: discoveryUrl,
          responseHash: hashItems(items), adapterVersion: this.version, failures,
          nextCursor: complete ? null : String(hasRetryable ? offset : nextOffset), catalogComplete: complete,
          metadata: { discovery: "sitemap", sitemapUrls: urls.length, candidates: candidates.length, offset, requested: batch.length, harvested: items.length, browserFallbacks: browserCount, failedUrls: failures.slice(0, 20) },
        };
      }

      const categoryMapping = selectorConfig(config.categoryMapping);
      if (!Object.keys(categoryMapping.selectors).length) throw new Error("DEFINITION_CONFIG: categoryMapping.selectors is required for category discovery");
      const page = await scrapeHarvestPage(discoveryUrl, categoryMapping, input.timeoutMs, allowBrowser, { sessionKey, discoverApi: config.discoverApi === true, allowedHosts: hosts, fallbackOnAccessDenied });
      if (page.strategy === "BROWSER") browserCount += 1;
      const candidates = [...new Map(page.page.items.filter((item) => item.name && item.url && hostAllowed(item.url, hosts)).map((item) => [item.url, item])).values()];
      if (!candidates.length) throw new Error("EMPTY_CATALOG: category page contained no product URLs matching the definition");
      const offset = Math.max(0, Number(input.cursor ?? 0) || 0);
      const batch = candidates.slice(offset, offset + Math.max(1, input.maxItems));
      const values = await mapConcurrent(batch, 4, async (candidate) => {
        try {
            const result = await readDetail(candidate.url, input, detailMapping, allowBrowser, undefined, sessionKey, fallbackOnAccessDenied);
          if (result?.strategy === "BROWSER") browserCount += 1;
          if (!result) failures.push(`${candidate.url}: product fields were not parseable`);
          return result?.item ?? null;
        } catch (error) { failures.push(`${candidate.url}: ${error instanceof Error ? error.message : "fetch failed"}`); return null; }
      });
      const items = values.filter((item): item is HarvestedItem => Boolean(item));
      const nextOffset = offset + batch.length;
      const hasRetryable = failures.some(retryableFailure);
      const complete = nextOffset >= candidates.length && !hasRetryable;
      return {
        items, strategy: browserCount ? "BROWSER" : "HTTP", requestedUrl: discoveryUrl, finalUrl: page.page.url,
        responseHash: hashItems(items), adapterVersion: this.version, failures,
        nextCursor: complete ? null : String(hasRetryable ? offset : nextOffset), catalogComplete: complete,
        metadata: { discovery: "category", discovered: candidates.length, offset, requested: batch.length, harvested: items.length, browserFallbacks: browserCount, apiCandidates: page.apiCandidates ?? [], failedUrls: failures.slice(0, 20) },
      };
    },
  };
}
