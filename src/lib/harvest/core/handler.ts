import { scrapePage } from "../../scraper";
import { bindInventoryItems, hashItems, normalizeItem, parseAdapterConfig } from "./helpers";
import type { HarvestDriver, HarvestedItem, ProviderHarvestResult, ShopAdapterInput } from "./types";

export function createHarvestHandler(drivers: HarvestDriver[]) {
  const registry = new Map(drivers.map((driver) => [driver.adapterKey, driver]));

  async function generic(input: ShopAdapterInput): Promise<ProviderHarvestResult> {
    const config = parseAdapterConfig(input.adapterConfig);
    const page = await scrapePage(input.website, {
      selectors: (config.selectors ?? {}) as Record<string, string>,
      itemSelector: typeof config.itemSelector === "string" ? config.itemSelector : undefined,
    });
    const raw = page.items
      .map((item) => normalizeItem(item, page.url))
      .filter((item): item is HarvestedItem => Boolean(item));
    const items = bindInventoryItems(raw, input.targets, input.maxItems).map((item) => item.url === page.url
      ? { ...item, sourceKind: "LIST_PAGE" as const, locatorType: "TEXT" as const, itemLocator: item.shopProductName }
      : item);
    return {
      items,
      strategy: "HTTP",
      requestedUrl: input.website,
      finalUrl: page.url,
      responseHash: hashItems(items),
      adapterVersion: "generic-2026-09-06.1",
      metadata: { configuredSelectors: Object.keys((config.selectors ?? {}) as object).length, targets: input.targets.length },
    };
  }

  return {
    adapterKeys: [...registry.keys()],
    hasDriver(adapterKey: string) {
      return registry.has(adapterKey);
    },
    harvest(input: ShopAdapterInput) {
      const driver = registry.get(input.adapterKey);
      if (!driver) return generic(input);
      const definition = input.definition;
      if (!definition) throw new Error(`No active database harvest definition for adapter "${input.adapterKey}"`);
      if (!definition.enabled) throw new Error(`Harvest definition "${definition.key}" is disabled`);
      if (definition.adapterKey !== driver.adapterKey) throw new Error(`Harvest definition adapter mismatch for "${driver.adapterKey}"`);
      if (definition.version !== driver.version) throw new Error(`Harvest definition "${definition.key}" version ${definition.version} does not match driver ${driver.version}`);
      if (!['HTTP', 'JSON', 'BROWSER'].includes(definition.strategy)) throw new Error(`Unsupported harvest strategy "${definition.strategy}"`);
      return driver.harvest({ ...input, maxItems: Math.max(1, Math.min(input.maxItems, 500)), adapterConfig: definition.config });
    },
  };
}

export function classifyHarvestFailure(error: unknown): { challengeType: string | null; message: string } {
  const message = error instanceof Error ? error.message : "Unknown provider fetch failure";
  if (/HTTP 403|forbidden|access denied/i.test(message)) return { challengeType: "ACCESS_DENIED", message };
  if (/HTTP 429|rate limit/i.test(message)) return { challengeType: "RATE_LIMIT", message };
  if (/captcha/i.test(message)) return { challengeType: "CAPTCHA", message };
  if (/login|sign in|unauthori[sz]ed|HTTP 401/i.test(message)) return { challengeType: "LOGIN", message };
  if (/challenge|checking your browser|just a moment/i.test(message)) return { challengeType: "JS_CHALLENGE", message };
  return { challengeType: null, message };
}
