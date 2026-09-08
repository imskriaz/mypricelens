import { createRetailDriver } from "./retail";
import { COUNTRY_IMPORTERS } from "./site-registry";

// Provider-specific URLs/selectors belong in the database HarvestDefinition
// row. These tiny code entries only select the reusable execution family and
// its audited adapter version; operators can change endpoints/selectors
// without rebuilding a worker.
const sites = COUNTRY_IMPORTERS.filter((site) => !site.adapterKey).map((site) => [site.key, site.version ?? "2026-09-07.2"] as const);

export const countryRetailDrivers = sites.map(([adapterKey, version]) => createRetailDriver({ adapterKey, version }));
