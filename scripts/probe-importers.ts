import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local", quiet: true });

async function main() {
  const [{ db }, { harvestProvider }] = await Promise.all([import("../imports/src/db"), import("../imports/src/harvest")]);
  const shops = await db.shop.findMany({
    where: { status: "ACTIVE", adapterMode: "live" },
    orderBy: [{ country: { sortOrder: "asc" } }, { name: "asc" }],
    include: {
      country: true,
      harvestDefinition: true,
      listings: {
        where: { status: "ACTIVE", sources: { some: { status: "ACTIVE" } } },
        orderBy: { lastSeenAt: "desc" },
        take: 8,
        include: { product: { select: { name: true, slug: true, unit: true } }, sources: { where: { status: "ACTIVE" }, orderBy: [{ isPrimary: "desc" }, { lastSeenAt: "desc" }] } },
      },
    },
  });
  const rows: Array<Record<string, unknown>> = [];
  for (const shop of shops) {
    if (!shop.harvestDefinition?.enabled) {
      rows.push({ country: shop.country.slug, shop: shop.name, adapter: shop.adapterKey, status: "DISABLED", items: 0, strategy: shop.harvestDefinition?.strategy ?? null, failure: shop.harvestDefinition?.notes ?? "Definition is disabled", ms: 0 });
      continue;
    }
    const started = Date.now();
    try {
      // Provider inventories naturally contain retired/stale URLs. Probe a
      // small approved sample so one discontinued SKU cannot misrepresent an
      // otherwise healthy price-refresh contract.
      const probeListings = shop.country.slug === "bd" ? shop.listings : [];
      const targets = probeListings.map((listing) => ({
          matchKey: listing.matchKey,
          name: listing.shopProductName || listing.product.name,
          slug: listing.product.slug,
          unit: listing.product.unit,
          url: listing.url,
          sources: listing.sources.map((source) => ({ url: source.url, kind: source.kind, locatorType: source.locatorType, itemLocator: source.itemLocator, fieldMap: source.fieldMap, isPrimary: source.isPrimary })),
        }));
      const operation = targets.length ? "PRICE_REFRESH" : "CATALOG_DISCOVERY";
      // Discovery probes need a small window rather than a single URL because
      // provider sitemaps commonly retain a few retired category/product URLs.
      // The production cursor consumes those safely and continues; the probe
      // should exercise that behavior instead of treating the first 404 as a
      // failure of the whole importer.
      const maxItems = targets.length ? targets.length : 8;
      const result = await harvestProvider({ id: shop.id, key: shop.key, website: shop.website, adapterKey: shop.adapterKey, adapterConfig: shop.adapterConfig, targets, timeoutMs: 8_000, maxItems, cursor: null, definition: shop.harvestDefinition ?? undefined });
      const empty = result.items.length === 0 && result.catalogComplete !== true;
      rows.push({ country: shop.country.slug, shop: shop.name, operation, adapter: shop.adapterKey, status: empty ? "FAILED" : result.failures?.length ? "PARTIAL" : "SUCCESS", items: result.items.length, strategy: result.strategy, failure: result.failures?.[0] ?? (empty ? `EMPTY_${operation}: no valid products in bounded probe` : null), ms: Date.now() - started });
    } catch (error) {
      rows.push({ country: shop.country.slug, shop: shop.name, adapter: shop.adapterKey, status: "FAILED", items: 0, failure: error instanceof Error ? error.message : "probe failed", ms: Date.now() - started });
    }
  }
  console.log(JSON.stringify(rows, null, 2));
  if (rows.some((row) => row.status === "FAILED")) process.exitCode = 1;
  await db.$disconnect();
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
