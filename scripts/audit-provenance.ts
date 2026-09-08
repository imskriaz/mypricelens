import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local", quiet: true });
// The production sync implementation is intentionally isolated to the
// dedicated import worker. This audit invokes it in-process, so opt into the
// same worker guard and explicitly allow the disposable simulation fixture.
process.env.IMPORT_WORKER_CHILD = "1";
process.env.PRICE_LENS_REAL_DATA_ONLY = "false";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  const { db } = await import("../src/lib/db");
  const { getProductCards, invalidateMarketCache } = await import("../src/lib/market");
  // Sync workers live in the standalone imports runtime. Keep this audit
  // pointed at the same implementation used by production workers instead
  // of the retired src/lib/sync compatibility module.
  const { runShopSyncLocal: runShopSync } = await import("../imports/src/sync");
  const { PUBLISHED_PRICE_MAX_AGE_DAYS } = await import("../src/lib/price-provenance");

  const tag = `provenance-audit-${Date.now().toString(36)}`;
  let shopId: string | null = null;
  let productId: string | null = null;
  let userId: string | null = null;

  try {
    const country = await db.country.findFirst({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
    });
    assert(country, "No active country is available for the provenance audit");
    const category = await db.category.findFirst({
      where: { countryId: country.id, status: "ACTIVE" },
      orderBy: { sortOrder: "asc" },
    });
    assert(category, "No active category is available for the provenance audit");

    const shop = await db.shop.create({
      data: {
        countryId: country.id,
        key: tag,
        slug: tag,
        name: "Provenance audit shop",
        website: "https://example.invalid/provenance-audit",
        color: "#334155",
        status: "ACTIVE",
        adapterMode: "simulation",
        adapterConfig: JSON.stringify({ catalogSize: 1, volatilityPct: 0, priceLevel: 1 }),
        syncEnabled: false,
      },
    });
    shopId = shop.id;

    const product = await db.product.create({
      data: {
        countryId: country.id,
        categoryId: category.id,
        slug: tag,
        name: "Provenance audit product",
        unit: "1 kg",
        emoji: "🧪",
        matchKey: tag,
        origin: "PROVIDER",
        status: "ACTIVE",
      },
    });
    productId = product.id;
    const initialLastSeenAt = new Date(Date.now() - 2 * 86_400_000);
    const listing = await db.listing.create({
      data: {
        productId: product.id,
        shopId: shop.id,
        matchKey: tag,
        shopProductName: product.name,
        inStock: true,
        status: "ACTIVE",
        lastSeenAt: initialLastSeenAt,
      },
    });
    await db.priceRecord.create({
      data: {
        listingId: listing.id,
        price: 101,
        inStock: true,
        recordedAt: new Date(Date.now() - 86_400_000),
        source: "SEED",
      },
    });

    const before = {
      products: await db.product.count({ where: { countryId: country.id } }),
      listings: await db.listing.count({ where: { shopId: shop.id } }),
    };
    const simulation = await runShopSync(shop.id, "MANUAL");
    assert(simulation.mode === "simulation" && simulation.published === false, "Simulation was reported as published");
    const simulated = await db.priceRecord.findFirst({
      where: { listingId: listing.id, source: "SIMULATION" },
      orderBy: { recordedAt: "desc" },
    });
    assert(simulated, "Simulation did not retain explicit SIMULATION provenance");
    const afterListing = await db.listing.findUnique({ where: { id: listing.id } });
    assert(afterListing?.lastSeenAt.getTime() === initialLastSeenAt.getTime() && afterListing.inStock === true, "Simulation changed public listing state");
    assert(await db.product.count({ where: { countryId: country.id } }) === before.products, "Simulation created a public product");
    assert(await db.listing.count({ where: { shopId: shop.id } }) === before.listings, "Simulation created a public listing");

    invalidateMarketCache();
    let cards = await getProductCards(country, { q: product.name, perPage: 10 });
    let card = cards.items.find((item) => item.id === product.id);
    assert(card?.bestPrice == null && card?.providerCount === 0, "Simulation or seed data reached a public current-price claim");

    await db.priceRecord.deleteMany({ where: { listingId: listing.id } });
    const published = await db.priceRecord.create({
      data: {
        listingId: listing.id,
        price: 123,
        inStock: true,
        recordedAt: new Date(),
        source: "MANUAL",
      },
    });
    await db.listing.update({ where: { id: listing.id }, data: { lastSeenAt: new Date(), inStock: true } });
    invalidateMarketCache();
    cards = await getProductCards(country, { q: product.name, perPage: 10 });
    card = cards.items.find((item) => item.id === product.id);
    assert(card?.bestPrice === 123 && card.providerCount === 1, "Fresh published provider data did not reach the public market");

    await db.priceRecord.update({
      where: { id: published.id },
      data: { recordedAt: new Date(Date.now() - (PUBLISHED_PRICE_MAX_AGE_DAYS + 2) * 86_400_000) },
    });
    userId = (await db.user.create({
      data: {
        email: `${tag}@example.invalid`,
        name: "Provenance Audit",
        handle: tag,
        passwordHash: "otp",
        role: "USER",
        roles: '["USER"]',
      },
    })).id;
    await db.userReport.create({
      data: {
        productId: product.id,
        userId,
        price: 130,
        channel: "IN_STORE",
        storeName: "Audit market",
      },
    });
    invalidateMarketCache();
    cards = await getProductCards(country, { q: product.name, perPage: 10 });
    card = cards.items.find((item) => item.id === product.id);
    assert(card?.bestPrice == null && card?.providerCount === 0, "Stale provider data was presented as current");
    assert(card?.consensus?.price === 130, "Community report disappeared when provider data became stale");

    const defaultShop = await db.shop.create({
      data: {
        countryId: country.id,
        key: `${tag}-default`,
        slug: `${tag}-default`,
        name: "Default mode audit shop",
        website: "https://example.invalid/default-mode",
        color: "#475569",
        status: "PENDING",
        syncEnabled: false,
      },
    });
    assert(defaultShop.adapterMode === "live", "Database default still creates simulation adapters");
    await db.shop.delete({ where: { id: defaultShop.id } });

    console.log("PASS simulation records are private, explicit, and side-effect free");
    console.log("PASS only fresh published provider sources power current market prices");
    console.log("PASS community reports remain separate when provider data is unavailable");
    console.log("PASS new database shops default to disabled live mode");
  } finally {
    if (productId) await db.product.deleteMany({ where: { id: productId } }).catch(() => {});
    // SyncRun is intentionally durable in production and therefore does not
    // cascade from Shop. The disposable audit fixture must remove its own run
    // before deleting the synthetic shop.
    if (shopId) await db.syncRun.deleteMany({ where: { shopId } }).catch(() => {});
    if (shopId) await db.shop.deleteMany({ where: { id: shopId } }).catch(() => {});
    await db.shop.deleteMany({ where: { key: `${tag}-default` } });
    if (userId) await db.user.deleteMany({ where: { id: userId } }).catch(() => {});
    assert(await db.product.count({ where: { id: productId || "missing-audit-id" } }) === 0, "Provenance product cleanup left rows");
    assert(await db.shop.count({ where: { OR: [{ id: shopId || "missing-audit-id" }, { key: `${tag}-default` }] } }) === 0, "Provenance shop cleanup left rows");
    assert(await db.user.count({ where: { id: userId || "missing-audit-id" } }) === 0, "Provenance user cleanup left rows");
    invalidateMarketCache();
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
