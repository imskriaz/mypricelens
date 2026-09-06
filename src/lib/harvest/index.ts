import { createHarvestHandler, classifyHarvestFailure } from "./core/handler";
import { chaldalDriver } from "./definitions/chaldal";
import { darazDriver } from "./definitions/daraz";
import { shwapnoDriver } from "./definitions/shwapno";
import { othobaDriver } from "./definitions/othoba";
import { meenaDriver } from "./definitions/meena";
import { harvestInProcess } from "./process-client";

const handler = createHarvestHandler([
  chaldalDriver,
  darazDriver,
  shwapnoDriver,
  othobaDriver,
  meenaDriver,
]);

export const BUILT_IN_HARVEST_ADAPTERS = handler.adapterKeys;
export const hasBuiltInHarvestDriver = handler.hasDriver;
export const harvestProviderLocal = handler.harvest;
export const harvestProvider = (input: import("./core/types").ShopAdapterInput) =>
  process.env.HARVEST_WORKER_CHILD === "1" ? handler.harvest(input) : harvestInProcess(input);
export { classifyHarvestFailure };
export type { HarvestedItem, KnownListingTarget, ProviderHarvestResult, ShopAdapterInput } from "./core/types";
