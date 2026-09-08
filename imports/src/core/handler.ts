import { parseAdapterConfig } from "./helpers";
import type { HarvestDriver, HarvestedItem, ProviderHarvestResult, ShopAdapterInput } from "./types";

export function createHarvestHandler(drivers: HarvestDriver[]) {
  const registry = new Map(drivers.map((driver) => [driver.adapterKey, driver]));

  return {
    adapterKeys: [...registry.keys()],
    hasDriver(adapterKey: string) {
      return registry.has(adapterKey);
    },
    harvest(input: ShopAdapterInput) {
      const driver = registry.get(input.adapterKey);
      if (!driver) throw new Error(`No installed importer driver for adapter "${input.adapterKey}"`);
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
