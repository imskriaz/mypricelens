import { createHarvestHandler, classifyHarvestFailure } from "./core/handler";
import { chaldalDriver } from "./definitions/chaldal";
import { darazDriver } from "./definitions/daraz";
import { shwapnoDriver } from "./definitions/shwapno";
import { othobaDriver } from "./definitions/othoba";
import { meenaDriver } from "./definitions/meena";
import { countryRetailDrivers } from "./definitions/country-retail";

const handler = createHarvestHandler([
  chaldalDriver,
  darazDriver,
  shwapnoDriver,
  othobaDriver,
  meenaDriver,
  ...countryRetailDrivers,
]);

export const BUILT_IN_HARVEST_ADAPTERS = handler.adapterKeys;
export const hasBuiltInHarvestDriver = handler.hasDriver;
export const harvestProvider = handler.harvest;
export { classifyHarvestFailure };
export type { HarvestedItem, KnownListingTarget, ProviderHarvestResult, ShopAdapterInput } from "./core/types";
