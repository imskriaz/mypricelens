// Shop-owner dashboard (/dash) — competitor analysis for the user's shops.
// Answers: where am I expensive vs the market best? who beats me and by how
// much? what should I reprice today?
import { db } from "./db";
import { addDays, dayKey } from "./format";

export type DashListing = {
  productId: string;
  productSlug: string;
  productName: string;
  emoji: string;
  unit: string;
  categoryName: string;
  myPrice: number | null;
  myInStock: boolean;
  marketBest: number | null;
  marketBestShop: string | null;
  gapPct: number | null; // my price vs market best (positive = I'm pricier)
  competitors: { shopName: string; price: number; inStock: boolean }[];
};

export type DashShop = {
  id: string;
  name: string;
  countrySlug: string;
  countryFlag: string;
  currencySymbol: string;
  listings: DashListing[];
  stats: {
    tracked: number;
    inStock: number;
    oos: number;
    cheapestOn: number;
    aboveMarket: number;
    avgGapPct: number | null;
    potentialSavings: number; // sum of (my price - market best) over listings where pricier
  };
};

export async function getOwnerDashboard(userId: string): Promise<DashShop[]> {
  const shops = await db.shop.findMany({
    where: { ownerId: userId, status: "ACTIVE" },
    include: { country: true },
    orderBy: { name: "asc" },
  });
  if (!shops.length) return [];

  const out: DashShop[] = [];
  for (const shop of shops) {
    const listings = await db.listing.findMany({
      where: { shopId: shop.id, status: "ACTIVE" },
      include: { product: { include: { category: true } } },
    });

    // latest record per listing
    const listingIds = listings.map((l) => l.id);
    const since = addDays(new Date(), -10);
    const records = listingIds.length
      ? await db.priceRecord.findMany({
          where: { listingId: { in: listingIds }, recordedAt: { gte: since } },
          orderBy: { recordedAt: "desc" },
        })
      : [];
    const latestByListing = new Map<string, { price: number; inStock: boolean }>();
    for (const r of records) {
      if (!latestByListing.has(r.listingId)) latestByListing.set(r.listingId, { price: r.price, inStock: r.inStock });
    }

    // competitor latest prices for the same products (any shop in the country)
    const productIds = listings.map((l) => l.productId);
    const rivals = productIds.length
      ? await db.listing.findMany({
          where: { productId: { in: productIds }, shop: { countryId: shop.countryId, status: "ACTIVE" }, shopId: { not: shop.id } },
          include: { product: true, shop: { select: { name: true } } },
        })
      : [];
    const rivalIds = rivals.map((r) => r.id);
    const rivalRecords = rivalIds.length
      ? await db.priceRecord.findMany({
          where: { listingId: { in: rivalIds }, recordedAt: { gte: since } },
          orderBy: { recordedAt: "desc" },
        })
      : [];
    const rivalLatest = new Map<string, { price: number; inStock: boolean; shopName: string }>();
    for (const r of rivalRecords) {
      if (!rivalLatest.has(r.listingId)) {
        const listing = rivals.find((x) => x.id === r.listingId)!;
        rivalLatest.set(r.listingId, { price: r.price, inStock: r.inStock, shopName: listing.shop.name });
      }
    }
    // group rival prices by product
    const rivalByProduct = new Map<string, { shopName: string; price: number; inStock: boolean }[]>();
    for (const [lid, v] of rivalLatest) {
      const listing = rivals.find((x) => x.id === lid)!;
      const arr = rivalByProduct.get(listing.productId) ?? [];
      arr.push({ shopName: v.shopName, price: v.price, inStock: v.inStock });
      rivalByProduct.set(listing.productId, arr);
    }

    const dashListings: DashListing[] = [];
    let cheapestOn = 0;
    let aboveMarket = 0;
    const gaps: number[] = [];
    let potentialSavings = 0;

    for (const l of listings) {
      const mine = latestByListing.get(l.id) ?? null;
      const rivalsForProduct = (rivalByProduct.get(l.productId) ?? []).sort((a, b) => a.price - b.price);
      const inStockRivals = rivalsForProduct.filter((r) => r.inStock);
      const pool = inStockRivals.length ? inStockRivals : rivalsForProduct;
      const marketBest = pool.length ? pool[0].price : null;
      const marketBestShop = pool.length ? pool[0].shopName : null;

      let gapPct: number | null = null;
      if (mine && marketBest != null && marketBest > 0) {
        gapPct = +(((mine.price - marketBest) / marketBest) * 100).toFixed(1);
        if (gapPct <= 0) cheapestOn += 1;
        else {
          aboveMarket += 1;
          gaps.push(gapPct);
          potentialSavings += mine.price - marketBest;
        }
      } else if (mine && !pool.length) {
        cheapestOn += 1; // only carrier
      }

      dashListings.push({
        productId: l.productId,
        productSlug: l.product.slug,
        productName: l.product.name,
        emoji: l.product.emoji,
        unit: l.product.unit,
        categoryName: l.product.category.name,
        myPrice: mine?.price ?? null,
        myInStock: mine?.inStock ?? false,
        marketBest,
        marketBestShop,
        gapPct,
        competitors: rivalsForProduct.slice(0, 5),
      });
    }

    dashListings.sort((a, b) => (b.gapPct ?? -999) - (a.gapPct ?? -999));

    out.push({
      id: shop.id,
      name: shop.name,
      countrySlug: shop.country.slug,
      countryFlag: shop.country.flag,
      currencySymbol: shop.country.currencySymbol,
      listings: dashListings,
      stats: {
        tracked: dashListings.length,
        inStock: dashListings.filter((x) => x.myInStock).length,
        oos: dashListings.filter((x) => !x.myInStock).length,
        cheapestOn,
        aboveMarket,
        avgGapPct: gaps.length ? +(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1) : null,
        potentialSavings: Math.round(potentialSavings * 100) / 100,
      },
    });
  }
  return out;
}

// claim an unowned shop (self-service link for shop owners)
export async function claimShop(userId: string, shopId: string): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const shop = await db.shop.findUnique({ where: { id: shopId } });
  if (!shop) return { ok: false, error: "Shop not found", status: 404 };
  if (shop.ownerId && shop.ownerId !== userId) return { ok: false, error: "This shop already has an owner", status: 409 };
  await db.shop.update({ where: { id: shopId }, data: { ownerId: userId } });
  const user = await db.user.findUnique({ where: { id: userId } });
  if (user && user.role === "USER") {
    await db.user.update({ where: { id: userId }, data: { role: "SHOP_OWNER" } });
  }
  return { ok: true };
}

// claimable shops (no owner yet) for the dash picker
export async function getClaimableShops() {
  return db.shop.findMany({
    where: { ownerId: null, status: { in: ["ACTIVE", "PENDING"] } },
    include: { country: { select: { slug: true, flag: true, name: true } } },
    orderBy: [{ countryId: "asc" }, { name: "asc" }],
    take: 100,
  }).then((rows) =>
    rows.map((s) => ({
      id: s.id,
      name: s.name,
      countrySlug: s.country.slug,
      countryFlag: s.country.flag,
      listings: 0,
    }))
  );
}
