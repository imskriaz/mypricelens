// Market engine v2 — per-country price intelligence.
// Provider snapshots (auto) and community reports (user) are computed and
// returned SEPARATELY. They are never merged into one number.
import { db } from "./db";
import { Prisma } from "@prisma/client";
import { cache as requestCache } from "react";
import { createHash } from "node:crypto";
import { addDays, dayKey } from "./format";
import { cache as sharedCache, invalidateCachePrefix } from "./cache";
import { fmtUnitPrice } from "./units";
import { isPublishedPriceFresh, publishedPriceCutoff, PUBLISHED_PRICE_SOURCES } from "./price-provenance";
import { loadTargetedTrendRead } from "./trend-read";
import { loadTargetedPriceChanges } from "./price-changes-read";

// ---------------------------------------------------------------------------
// Cache (30s TTL, invalidated on writes)
// ---------------------------------------------------------------------------
export function invalidateMarketCache() {
  invalidateCachePrefix("market:");
  invalidateCachePrefix("metamap:"); // meta map follows catalog writes too
  invalidateCachePrefix("trust:");
}
async function cached<T>(key: string, fn: () => Promise<T>, ttlMs = 30_000): Promise<T> {
  // The revision fence changes only when an importer or catalog mutation
  // invalidates market data. Cache the fence briefly so a page render that
  // asks for several market read models does not issue one config query per
  // model. Explicit invalidation clears this entry immediately.
  const revision = await sharedCache("market:revision", async () => (
    db.siteConfig.findUnique({ where: { key: "runtime.importRevision" }, select: { value: true } })
      .then((row) => row?.value ?? "0")
  ), 1_000);
  return sharedCache(`market:${revision}:${key}`, fn, ttlMs);
}

// ---------------------------------------------------------------------------
// Countries
// ---------------------------------------------------------------------------
export type CountryRow = {
  id: string;
  slug: string;
  name: string;
  code: string;
  currency: string;
  currencySymbol: string;
  flag: string;
  isDefault: boolean;
  active: boolean;
};

export async function getCountries(activeOnly = true): Promise<CountryRow[]> {
  return cached("countries:" + activeOnly, async () => {
    const rows = await db.country.findMany({
      where: activeOnly ? { active: true } : undefined,
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    return rows.map((c) => ({
      id: c.id, slug: c.slug, name: c.name, code: c.code, currency: c.currency,
      currencySymbol: c.currencySymbol, flag: c.flag, isDefault: c.isDefault, active: c.active,
    }));
  }, 120_000);
}

export async function getCountry(slug: string): Promise<CountryRow | null> {
  const all = await getCountries(false);
  return all.find((c) => c.slug === slug && c.active) ?? null;
}

export async function getDefaultCountry(): Promise<CountryRow> {
  const all = await getCountries(true);
  return all.find((c) => c.isDefault) ?? all[0];
}

// ---------------------------------------------------------------------------
// Shared shapes
// ---------------------------------------------------------------------------
export type ShopBrief = {
  id: string;
  key: string;
  slug: string;
  name: string;
  tagline: string | null;
  color: string;
  website: string;
  // delivery pricing — powers the cart's smart delivery plan
  deliveryMode: string; // FREE | FIXED | PER_KG | PERCENT
  deliveryAmount: number;
  deliveryMinOrder: number | null;
  deliveryFreeOver: number | null;
  deliveryNote: string | null;
};

export type Consensus = {
  price: number;
  count: number;
  reporters: number;
  lastAt: string;
} | null;

export type ProductCard = {
  id: string;
  slug: string;
  name: string;
  brand: string | null;
  unit: string;
  emoji: string;
  imageUrl: string | null; // validated remote URL — never stored locally
  categorySlug: string;
  categoryName: string;
  categoryEmoji: string;
  subSlug: string | null; // leaf subcategory (null when the category is flat)
  subName: string | null;
  origin: string;
  bestPrice: number | null;
  bestShop: ShopBrief | null;
  bestInStock: boolean;
  providerCount: number;
  unitPriceLabel: string | null; // e.g. "৳105/kg" — true value across pack sizes
  dayChange: number | null;
  dayPct: number | null;
  weekChange: number | null;
  weekPct: number | null;
  low30: number | null;
  high30: number | null;
  spark: { d: string; v: number }[];
  consensus: Consensus;
  views: number | null; // impression matrix (popularity)
};

// ---------------------------------------------------------------------------
// Country data loader (bulk + in-memory aggregation)
// ---------------------------------------------------------------------------
type ListingAgg = {
  listingId: string;
  productId: string;
  matchKey: string;
  url: string | null;
  currentInStock: boolean;
  shop: ShopBrief;
  series: Map<string, { price: number; inStock: boolean }>;
  days: string[]; // sorted day keys
};

type ProductAgg = {
  id: string;
  canonicalProductId: string | null;
  slug: string;
  name: string;
  brand: string | null;
  unit: string;
  emoji: string;
  imageUrl: string | null;
  description: string | null;
  note: string | null;
  origin: string;
  status: string;
  createdAt: Date;
  categorySlug: string; // TOP-LEVEL category (parent when the product sits in a sub)
  categoryName: string;
  categoryEmoji: string;
  subSlug: string | null; // leaf subcategory slug (null when flat)
  subName: string | null;
  leafSlug: string; // the actual category row the product points at
  listings: ListingAgg[];
};

type CountryData = {
  products: ProductAgg[];
  reports: {
    id: string;
    productId: string;
    userId: string;
    userName: string;
    shopId: string | null;
    price: number;
    channel: string;
    storeName: string | null;
    location: string | null;
    note: string | null;
    createdAt: Date;
  }[];
  reportsByProduct: Map<string, CountryData["reports"]>;
  shops: ShopBrief[];
  axis: string[]; // last 30 day keys ascending
  viewsByProduct: Map<string, { views: number; linkOpens: number }>; // impression matrix
};

async function loadCountryData(countryId: string, productIds?: string[]): Promise<CountryData> {
  const scopedIds = productIds?.length ? [...new Set(productIds)].sort() : null;
  const productWhere = scopedIds ? { id: { in: scopedIds } } : undefined;
  const scopeHash = scopedIds ? createHash("sha256").update(scopedIds.join("\0")).digest("base64url") : null;
  const cacheKey = scopeHash ? `country-scope:${countryId}:${scopeHash}` : `country:${countryId}`;
  return cached(cacheKey, async () => {
    const listings = await db.listing.findMany({
      where: { status: "ACTIVE", shop: { countryId, status: "ACTIVE" }, product: productWhere },
      include: {
        shop: { select: { id: true, key: true, slug: true, name: true, tagline: true, color: true, website: true, deliveryMode: true, deliveryAmount: true, deliveryMinOrder: true, deliveryFreeOver: true, deliveryNote: true } },
        product: { include: { category: { include: { parent: true } } } },
      },
    });

    const listingIds = listings.map((l) => l.id);
    const since = addDays(new Date(), -45);
    const records = listingIds.length
      ? await db.priceRecord.findMany({
          where: {
            listingId: { in: listingIds },
            recordedAt: { gte: since },
            source: { in: [...PUBLISHED_PRICE_SOURCES] },
          },
          select: { listingId: true, recordedAt: true, price: true, inStock: true },
          orderBy: { recordedAt: "asc" },
        })
      : [];

    const byListing = new Map<string, ListingAgg>();
    for (const l of listings) {
      byListing.set(l.id, {
        listingId: l.id,
        productId: l.productId,
        matchKey: l.matchKey,
        url: l.url,
        currentInStock: l.inStock,
        shop: l.shop,
        series: new Map(),
        days: [],
      });
    }
    for (const r of records) {
      const agg = byListing.get(r.listingId);
      if (!agg) continue;
      const k = dayKey(r.recordedAt);
      agg.series.set(k, { price: r.price, inStock: r.inStock });
    }
    for (const agg of byListing.values()) agg.days = [...agg.series.keys()].sort();

    const productsMap = new Map<string, ProductAgg>();
    const shopsMap = new Map<string, ShopBrief>();
    for (const l of listings) {
      const p = l.product;
      if (!productsMap.has(p.id)) {
        const leaf = p.category;
        const top = leaf.parent ?? leaf; // subcategory → its parent category
        productsMap.set(p.id, {
          id: p.id, canonicalProductId: p.canonicalProductId, slug: p.slug, name: p.name, brand: p.brand, unit: p.unit, emoji: p.emoji,
          imageUrl: p.imageUrl, // URL only (never the bytes); UI falls back to emoji if it fails to load
          description: p.description, note: p.note, origin: p.origin, status: p.status, createdAt: p.createdAt,
          categorySlug: top.slug, categoryName: top.name, categoryEmoji: top.emoji,
          subSlug: leaf.parent ? leaf.slug : null,
          subName: leaf.parent ? leaf.name : null,
          leafSlug: leaf.slug,
          listings: [],
        });
      }
      productsMap.get(p.id)!.listings.push(byListing.get(l.id)!);
      shopsMap.set(l.shop.id, l.shop);
    }

    // include community-listed products with no listings yet (PENDING/ACTIVE)
    const extraProducts = await db.product.findMany({
      where: { countryId, ...productWhere, listings: { none: {} }, status: { in: ["ACTIVE", "PENDING"] } },
      include: { category: { include: { parent: true } } },
    });
    for (const p of extraProducts) {
      const leaf = p.category;
      const top = leaf.parent ?? leaf;
      productsMap.set(p.id, {
        id: p.id, canonicalProductId: p.canonicalProductId, slug: p.slug, name: p.name, brand: p.brand, unit: p.unit, emoji: p.emoji,
        imageUrl: p.imageUrl,
        description: p.description, note: p.note, origin: p.origin, status: p.status, createdAt: p.createdAt,
        categorySlug: top.slug, categoryName: top.name, categoryEmoji: top.emoji,
        subSlug: leaf.parent ? leaf.slug : null,
        subName: leaf.parent ? leaf.name : null,
        leafSlug: leaf.slug,
        listings: [],
      });
    }

    const reportSince = addDays(new Date(), -35);
    const [reports, metricRows] = await Promise.all([
      db.userReport.findMany({
        where: { product: { countryId, ...productWhere }, createdAt: { gte: reportSince } },
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      }),
      db.productMetric.findMany({
        where: { product: { countryId, ...productWhere } },
        select: { productId: true, views: true, linkOpens: true },
      }),
    ]);
    const viewsByProduct = new Map<string, { views: number; linkOpens: number }>();
    for (const m of metricRows) viewsByProduct.set(m.productId, { views: m.views, linkOpens: m.linkOpens });

    const axis: string[] = [];
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    for (let i = 29; i >= 0; i--) axis.push(dayKey(addDays(today, -i)));

    const reportRows = reports.map((r) => ({
      id: r.id, productId: r.productId, userId: r.userId, userName: r.user.name,
      shopId: r.shopId, price: r.price, note: r.note, createdAt: r.createdAt,
      channel: r.channel, storeName: r.storeName, location: r.location,
    }));
    // Index references once per load instead of scanning every country's report
    // for every card. Preserve report ordering for consensus tie-breaks.
    const reportsByProduct = new Map<string, CountryData["reports"]>();
    for (const report of reportRows) {
      const productReports = reportsByProduct.get(report.productId);
      if (productReports) productReports.push(report);
      else reportsByProduct.set(report.productId, [report]);
    }

    return {
      products: [...productsMap.values()],
      reports: reportRows,
      reportsByProduct,
      shops: [...shopsMap.values()],
      axis,
      viewsByProduct,
    };
  });
}

// ---------------------------------------------------------------------------
// Computation helpers
// ---------------------------------------------------------------------------
function latestOf(agg: ListingAgg): { day: string; price: number; inStock: boolean } | null {
  for (let i = agg.days.length - 1; i >= 0; i--) {
    const day = agg.days[i];
    const rec = agg.series.get(day)!;
    // The listing is the current availability projection. PriceRecord keeps
    // only sellable historical amounts, so override its availability bit with
    // the latest listing state when deciding what suppliers can sell now.
    return { day, price: rec.price, inStock: agg.currentInStock && rec.inStock };
  }
  return null;
}

function priceOn(agg: ListingAgg, day: string): number | null {
  const record = agg.series.get(day);
  return record?.inStock ? record.price : null;
}

function bestSeriesFor(product: ProductAgg, axis: string[]): { d: string; v: number }[] {
  const out: { d: string; v: number }[] = [];
  for (const day of axis) {
    let best: number | null = null;
    for (const l of product.listings) {
      const p = priceOn(l, day);
      if (p != null && (best == null || p < best)) best = p;
    }
    if (best != null) out.push({ d: day, v: best });
  }
  return out;
}

function consensusFor(
  reports: CountryData["reports"],
  windowDays: number
): Consensus {
  const cutoff = Date.now() - windowDays * 24 * 3600 * 1000;
  const counts = new Map<number, { count: number; last: number }>();
  const reporters = new Set<string>();
  let lastAt = -Infinity;
  for (const r of reports) {
    const createdAt = r.createdAt.getTime();
    if (createdAt < cutoff) continue;
    reporters.add(r.userId);
    lastAt = Math.max(lastAt, createdAt);
    const key = Math.round(r.price);
    const cur = counts.get(key) ?? { count: 0, last: 0 };
    cur.count += 1;
    cur.last = Math.max(cur.last, createdAt);
    counts.set(key, cur);
  }
  if (!counts.size) return null;
  let mode = 0;
  let bestStat = { count: -1, last: -1 };
  for (const [price, stat] of counts) {
    if (
      stat.count > bestStat.count ||
      (stat.count === bestStat.count && stat.last > bestStat.last)
    ) {
      mode = price;
      bestStat = stat;
    }
  }
  return {
    price: mode,
    count: bestStat.count,
    reporters: reporters.size,
    lastAt: new Date(lastAt).toISOString(),
  };
}

function toCard(
  product: ProductAgg,
  data: CountryData,
  axis: string[],
  windowDays: number,
  currencySymbol = "৳"
): ProductCard {
  // latest price per listing
  const latest = product.listings
    .map((l) => ({ l, v: latestOf(l) }))
    .filter((x) => x.v != null && isPublishedPriceFresh(x.v.day)) as { l: ListingAgg; v: { day: string; price: number; inStock: boolean } }[];

  const inStockLatest = latest.filter((x) => x.v.inStock);
  const pool = inStockLatest;

  let bestPrice: number | null = null;
  let bestShop: ShopBrief | null = null;
  let bestInStock = false;
  for (const x of pool) {
    if (bestPrice == null || x.v.price < bestPrice) {
      bestPrice = x.v.price;
      bestShop = x.l.shop;
      bestInStock = x.v.inStock;
    }
  }

  // best-per-day series (min across listings)
  const series = bestSeriesFor(product, axis);
  const last = series.length ? series[series.length - 1] : null;
  const prev =
    series.length > 1 ? series[series.length - 2] : null;
  const weekAgo =
    series.length >= 8 ? series[series.length - 8] : series[0] ?? null;

  const vals = series.map((s) => s.v);
  const low30 = vals.length ? Math.min(...vals) : null;
  const high30 = vals.length ? Math.max(...vals) : null;

  const dayChange = last && prev ? last.v - prev.v : null;
  const dayPct = last && prev && prev.v > 0 ? ((last.v - prev.v) / prev.v) * 100 : null;
  const weekChange = last && weekAgo ? last.v - weekAgo.v : null;
  const weekPct = last && weekAgo && weekAgo.v > 0 ? ((last.v - weekAgo.v) / weekAgo.v) * 100 : null;

  const unitPriceLabel = bestPrice != null ? fmtUnitPrice(bestPrice, product.unit, currencySymbol) : null;

  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    unit: product.unit,
    emoji: product.emoji,
    imageUrl: product.imageUrl,
    categorySlug: product.categorySlug,
    categoryName: product.categoryName,
    categoryEmoji: product.categoryEmoji,
    subSlug: product.subSlug,
    subName: product.subName,
    origin: product.origin,
    bestPrice,
    bestShop,
    bestInStock,
    providerCount: latest.length,
    unitPriceLabel,
    dayChange,
    dayPct,
    weekChange,
    weekPct,
    low30,
    high30,
    spark: series.slice(-30),
    consensus: consensusFor(data.reportsByProduct.get(product.id) ?? [], windowDays),
    views: data.viewsByProduct.get(product.id)?.views ?? null,
  };
}

// ---------------------------------------------------------------------------
// Public queries
// ---------------------------------------------------------------------------
export type ProductQuery = {
  q?: string;
  category?: string;
  sub?: string; // leaf subcategory slug
  shop?: string; // shop slug — products carried by this provider
  brand?: string; // meta-map brand facet
  unit?: string; // meta-map unit facet
  minPrice?: number;
  maxPrice?: number;
  sort?: string;
  inStock?: boolean;
  hasCommunity?: boolean;
  page?: number;
  perPage?: number;
};

type ProductRankRow = {
  id: string | null;
  total: bigint | number;
  ordinal: bigint | number | null;
};

/**
 * Catalog predicates shared by the list ranker and facets query. Keep this in
 * SQL so an unfiltered page never materializes every country's product,
 * listing, price-history and report row in the web process.
 *
 * Public country catalogs require country-local provider price evidence. A
 * cross-country identity or an empty local Product projection is not enough
 * to list an item in that country.
 */
function eligibleProductsSql(
  countryId: string,
  query: Pick<ProductQuery, "q" | "category" | "sub" | "shop" | "brand" | "unit">,
): Prisma.Sql {
  const predicates: Prisma.Sql[] = [
    Prisma.sql`p."countryId" = ${countryId}`,
    Prisma.sql`p."status" = 'ACTIVE'`,
    Prisma.sql`EXISTS (
      SELECT 1
      FROM "Listing" priced_listing
      JOIN "Shop" priced_shop ON priced_shop."id" = priced_listing."shopId"
      JOIN "PriceRecord" priced_record ON priced_record."listingId" = priced_listing."id"
      WHERE priced_listing."productId" = p."id"
        AND priced_listing."status" = 'ACTIVE'
        AND priced_shop."status" = 'ACTIVE'
        AND priced_shop."countryId" = ${countryId}
        AND priced_record."source" IN (${Prisma.join(PUBLISHED_PRICE_SOURCES.map((source) => Prisma.sql`${source}`))})
    )`,
  ];

  const q = (query.q ?? "").trim();
  if (q) {
    predicates.push(Prisma.sql`(
      STRPOS(LOWER(p."name"), LOWER(${q})) > 0
      OR STRPOS(LOWER(COALESCE(p."brand", '')), LOWER(${q})) > 0
      OR STRPOS(LOWER(COALESCE(parent_category."name", leaf_category."name")), LOWER(${q})) > 0
      OR (parent_category."id" IS NOT NULL AND STRPOS(LOWER(leaf_category."name"), LOWER(${q})) > 0)
    )`);
  }
  if (query.category) {
    predicates.push(Prisma.sql`(
      COALESCE(parent_category."slug", leaf_category."slug") = ${query.category}
      OR (parent_category."id" IS NOT NULL AND leaf_category."slug" = ${query.category})
    )`);
  }
  if (query.sub) predicates.push(Prisma.sql`leaf_category."slug" = ${query.sub}`);
  if (query.shop) {
    predicates.push(Prisma.sql`EXISTS (
      SELECT 1
      FROM "Listing" shop_listing
      JOIN "Shop" selected_shop ON selected_shop."id" = shop_listing."shopId"
      WHERE shop_listing."productId" = p."id"
        AND shop_listing."status" = 'ACTIVE'
        AND selected_shop."status" = 'ACTIVE'
        AND selected_shop."countryId" = ${countryId}
        AND selected_shop."slug" = ${query.shop}
    )`);
  }
  if (query.brand) {
    predicates.push(Prisma.sql`LOWER(COALESCE(p."brand", '')) = LOWER(${query.brand})`);
  }
  if (query.unit) predicates.push(Prisma.sql`p."unit" = ${query.unit}`);

  return Prisma.sql`
    SELECT p."id", p."name"
    FROM "Product" p
    JOIN "Category" leaf_category ON leaf_category."id" = p."categoryId"
    LEFT JOIN "Category" parent_category ON parent_category."id" = leaf_category."parentId"
    WHERE ${Prisma.join(predicates, " AND ")}
  `;
}

function productRankOrder(sort: string | undefined): Prisma.Sql {
  switch (sort) {
    case "best-picks": return Prisma.sql`(
      CASE WHEN rank_input.low_30 IS NOT NULL AND rank_input.low_30 <> 0 AND rank_input.best_price IS NOT NULL
        THEN ((rank_input.low_30 - rank_input.best_price) / rank_input.low_30) * 200 ELSE 0 END
      + GREATEST(0, -COALESCE(rank_input.day_pct, 0))
      + CASE WHEN rank_input.consensus_count IS NOT NULL THEN 3 ELSE 0 END
    ) DESC, rank_input."id" ASC`;
    case "price-asc": return Prisma.sql`COALESCE(rank_input.best_price, 1000000000000) ASC, rank_input."id" ASC`;
    case "price-desc": return Prisma.sql`COALESCE(rank_input.best_price, -1) DESC, rank_input."id" ASC`;
    case "drop": return Prisma.sql`COALESCE(rank_input.day_pct, 999) ASC, rank_input."id" ASC`;
    case "rise": return Prisma.sql`COALESCE(rank_input.day_pct, -999) DESC, rank_input."id" ASC`;
    case "name": return Prisma.sql`rank_input."name" ASC, rank_input."id" ASC`;
    case "community": return Prisma.sql`COALESCE(rank_input.consensus_count, 0) DESC, rank_input."id" ASC`;
    case "popular": return Prisma.sql`COALESCE(rank_input.views, -1) DESC, rank_input."id" ASC`;
    default:
      return Prisma.sql`(
        COALESCE(rank_input.consensus_count, 0) * 3
        + ABS(COALESCE(rank_input.day_pct, 0))
        + ABS(COALESCE(rank_input.week_pct, 0)) * 0.4
        + COALESCE(rank_input.provider_count, 0) * 0.1
      ) DESC, rank_input."id" ASC`;
  }
}

async function getRankedProductIds(
  country: CountryRow,
  query: ProductQuery,
  consensusWindow: number,
  page: number,
  perPage: number,
): Promise<{ ids: string[]; total: number }> {
  const now = new Date();
  const historySince = addDays(now, -45);
  const axisStart = addDays(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())), -29);
  const axisEnd = addDays(axisStart, 29);
  const freshCutoffDay = dayKey(publishedPriceCutoff(now.getTime()));
  const reportCutoff = new Date(now.getTime() - consensusWindow * 86_400_000);
  const offset = (page - 1) * perPage;
  const publishedSources = Prisma.join(PUBLISHED_PRICE_SOURCES.map((source) => Prisma.sql`${source}`));
  const eligibility = eligibleProductsSql(country.id, query);
  const order = productRankOrder(query.sort);
  const sort = query.sort;
  const needsCurrent = sort == null || !["drop", "rise", "name", "community", "popular"].includes(sort)
    || query.inStock === true || query.minPrice != null || query.maxPrice != null;
  const needsDaily = sort == null || !["price-asc", "price-desc", "name", "community", "popular"].includes(sort);
  const needsConsensus = sort == null || !["price-asc", "price-desc", "drop", "rise", "name", "popular"].includes(sort)
    || query.hasCommunity === true;
  const currentColumns = needsCurrent
    ? Prisma.sql`current_summary.best_price, current_summary.provider_count`
    : Prisma.sql`NULL::double precision AS best_price, NULL::int AS provider_count`;
  const dailyColumns = needsDaily
    ? Prisma.sql`daily_summary.day_pct, daily_summary.week_pct, daily_summary.low_30`
    : Prisma.sql`NULL::double precision AS day_pct, NULL::double precision AS week_pct, NULL::double precision AS low_30`;
  const consensusColumn = needsConsensus
    ? Prisma.sql`consensus_summary.consensus_count`
    : Prisma.sql`NULL::int AS consensus_count`;
  const currentJoin = needsCurrent
    ? Prisma.sql`LEFT JOIN current_summary ON current_summary.product_id = eligible."id"`
    : Prisma.empty;
  const dailyJoin = needsDaily
    ? Prisma.sql`LEFT JOIN daily_summary ON daily_summary.product_id = eligible."id"`
    : Prisma.empty;
  const consensusJoin = needsConsensus
    ? Prisma.sql`LEFT JOIN consensus_summary ON consensus_summary.product_id = eligible."id"`
    : Prisma.empty;
  const postFilters: Prisma.Sql[] = [];
  if (query.inStock) postFilters.push(Prisma.sql`rank_input.best_price IS NOT NULL`);
  if (query.hasCommunity) postFilters.push(Prisma.sql`rank_input.consensus_count IS NOT NULL`);
  if (query.minPrice != null) postFilters.push(Prisma.sql`rank_input.best_price >= ${query.minPrice}`);
  if (query.maxPrice != null) postFilters.push(Prisma.sql`rank_input.best_price <= ${query.maxPrice}`);
  const postFilterSql = postFilters.length
    ? Prisma.sql`WHERE ${Prisma.join(postFilters, " AND ")}`
    : Prisma.empty;

  const rows = await db.$queryRaw<ProductRankRow[]>(Prisma.sql`
    WITH eligible AS MATERIALIZED (${eligibility}),
    provider_daily AS MATERIALIZED (
      SELECT DISTINCT ON (
        listing."id",
        (price."recordedAt" AT TIME ZONE 'UTC')::date
      )
        listing."productId" AS product_id,
        listing."id" AS listing_id,
        (price."recordedAt" AT TIME ZONE 'UTC')::date AS price_day,
        price."price" AS price,
        price."inStock" AS in_stock,
        price."recordedAt" AS recorded_at
      FROM "Listing" listing
      JOIN eligible ON eligible."id" = listing."productId"
      JOIN "Shop" shop ON shop."id" = listing."shopId" AND shop."status" = 'ACTIVE'
      JOIN "PriceRecord" price ON price."listingId" = listing."id"
      WHERE listing."status" = 'ACTIVE'
        AND shop."countryId" = ${country.id}
        AND price."recordedAt" >= ${historySince}
        AND price."source" IN (${publishedSources})
      ORDER BY listing."id", (price."recordedAt" AT TIME ZONE 'UTC')::date, price."recordedAt" DESC
    ),
    current_provider AS (
      SELECT DISTINCT ON (provider_daily.listing_id)
        provider_daily.product_id,
        provider_daily.listing_id,
        provider_daily.price_day,
        provider_daily.price,
        provider_daily.in_stock
      FROM provider_daily
      ORDER BY provider_daily.listing_id, provider_daily.price_day DESC, provider_daily.recorded_at DESC
    ),
    current_summary AS (
      SELECT
        current_provider.product_id,
        COUNT(*) FILTER (WHERE current_provider.price_day >= ${freshCutoffDay}::date)::int AS provider_count,
        MIN(current_provider.price) FILTER (
          WHERE current_provider.price_day >= ${freshCutoffDay}::date AND current_provider.in_stock
        ) AS best_price
      FROM current_provider
      GROUP BY current_provider.product_id
    ),
    daily_best AS (
      SELECT
        provider_daily.product_id,
        provider_daily.price_day,
        MIN(provider_daily.price) AS best_price
      FROM provider_daily
      WHERE provider_daily.in_stock
        AND provider_daily.price_day BETWEEN ${axisStart}::date AND ${axisEnd}::date
      GROUP BY provider_daily.product_id, provider_daily.price_day
    ),
    daily_arrays AS (
      SELECT
        daily_best.product_id,
        ARRAY_AGG(daily_best.best_price ORDER BY daily_best.price_day DESC) AS prices_desc,
        COUNT(*)::int AS price_days,
        MIN(daily_best.best_price) AS low_30
      FROM daily_best
      GROUP BY daily_best.product_id
    ),
    daily_summary AS (
      SELECT
        daily_arrays.product_id,
        CASE
          WHEN daily_arrays.price_days >= 2 AND daily_arrays.prices_desc[2] > 0
          THEN ((daily_arrays.prices_desc[1] - daily_arrays.prices_desc[2]) / daily_arrays.prices_desc[2]) * 100
          ELSE NULL
        END AS day_pct,
        CASE
          WHEN daily_arrays.price_days >= 1
            AND daily_arrays.prices_desc[
              CASE WHEN daily_arrays.price_days >= 8 THEN 8 ELSE daily_arrays.price_days END
            ] > 0
          THEN (
            (daily_arrays.prices_desc[1] - daily_arrays.prices_desc[
              CASE WHEN daily_arrays.price_days >= 8 THEN 8 ELSE daily_arrays.price_days END
            ])
            / daily_arrays.prices_desc[
              CASE WHEN daily_arrays.price_days >= 8 THEN 8 ELSE daily_arrays.price_days END
            ]
          ) * 100
          ELSE NULL
        END AS week_pct,
        daily_arrays.low_30
      FROM daily_arrays
    ),
    report_bins AS (
      SELECT
        report."productId" AS product_id,
        ROUND(report."price"::numeric) AS rounded_price,
        COUNT(*)::int AS report_count,
        MAX(report."createdAt") AS last_at
      FROM "UserReport" report
      JOIN eligible ON eligible."id" = report."productId"
      WHERE report."createdAt" >= ${reportCutoff}
      GROUP BY report."productId", ROUND(report."price"::numeric)
    ),
    consensus_summary AS (
      SELECT ranked.product_id, ranked.report_count AS consensus_count
      FROM (
        SELECT
          report_bins.*,
          ROW_NUMBER() OVER (
            PARTITION BY report_bins.product_id
            ORDER BY report_bins.report_count DESC, report_bins.last_at DESC, report_bins.rounded_price ASC
          ) AS choice
        FROM report_bins
      ) ranked
      WHERE ranked.choice = 1
    ),
    rank_input AS (
      SELECT
        eligible."id",
        eligible."name",
        ${currentColumns},
        ${dailyColumns},
        ${consensusColumn},
        metric."views" AS views
      FROM eligible
      ${currentJoin}
      ${dailyJoin}
      ${consensusJoin}
      LEFT JOIN "ProductMetric" metric ON metric."productId" = eligible."id"
    ),
    filtered AS (
      SELECT * FROM rank_input
      ${postFilterSql}
    ),
    ranked AS (
      SELECT
        rank_input."id",
        ROW_NUMBER() OVER (ORDER BY ${order}) AS ordinal
      FROM filtered AS rank_input
    ),
    totals AS (SELECT COUNT(*)::int AS total FROM filtered)
    SELECT ranked."id", totals.total, ranked.ordinal
    FROM totals
    LEFT JOIN ranked
      ON ranked.ordinal > ${offset}
      AND ranked.ordinal <= ${offset + perPage}
    ORDER BY ranked.ordinal ASC NULLS LAST
  `);
  return {
    ids: rows.flatMap((row) => row.id ? [row.id] : []),
    total: Number(rows[0]?.total ?? 0),
  };
}

export async function getProductCards(
  country: CountryRow,
  query: ProductQuery,
  consensusWindow = 30
): Promise<{ items: ProductCard[]; total: number; page: number; perPage: number }> {
  const perPage = query.perPage ?? 24;
  const page = Math.max(1, query.page ?? 1);
  const key = createHash("sha256").update(JSON.stringify([
    country.id,
    query.q ?? null,
    query.category ?? null,
    query.sub ?? null,
    query.shop ?? null,
    query.brand ?? null,
    query.unit ?? null,
    query.minPrice ?? null,
    query.maxPrice ?? null,
    query.sort ?? null,
    query.inStock ?? null,
    query.hasCommunity ?? null,
    page,
    perPage,
    consensusWindow,
  ])).digest("base64url");

  return cached(`product-cards:${key}`, async () => {
    const ranked = await getRankedProductIds(country, query, consensusWindow, page, perPage);
    if (!ranked.ids.length) return { items: [], total: ranked.total, page, perPage };

    // Only displayed products pay the cost of loading 30-day chart history,
    // reports and listing/shop projections. Ranking still ran over the full
    // eligible set before pagination in PostgreSQL.
    const data = await loadCountryData(country.id, ranked.ids);
    const cardsById = new Map(
      data.products
        .filter((product) => product.status === "ACTIVE")
        .map((product) => [
          product.id,
          toCard(product, data, data.axis, consensusWindow, country.currencySymbol),
        ]),
    );
    return {
      items: ranked.ids.flatMap((id) => {
        const card = cardsById.get(id);
        return card ? [card] : [];
      }),
      total: ranked.total,
      page,
      perPage,
    };
  });
}

// ---------------------------------------------------------------------------
// Product facets — powers the products-page filter modal. Facets are CONTEXT-
// AWARE: they respect the currently selected category/sub so options update
// together (category select → sub + brand + unit + price range re-derive).
// Shops are returned ranked by coverage (top 5 shown, total kept so the UI
// can say "+N more" — we track more than we show).
// ---------------------------------------------------------------------------
export type ProductFacets = {
  shops: { slug: string; name: string; color: string; count: number }[]; // ranked by count desc
  shopsTotal: number;
  brands: { name: string; count: number }[];
  units: { name: string; count: number }[];
  priceMin: number | null;
  priceMax: number | null;
  totalProducts: number;
};

type ProductFacetSqlRow = {
  kind: "summary" | "shop" | "brand" | "unit";
  slug: string | null;
  name: string | null;
  color: string | null;
  count: number | bigint;
  price_min: number | null;
  price_max: number | null;
};

export async function getProductsFacets(
  country: CountryRow,
  ctx: { category?: string; sub?: string } = {}
): Promise<ProductFacets> {
  const key = createHash("sha256").update(JSON.stringify([
    country.id,
    ctx.category ?? null,
    ctx.sub ?? null,
  ])).digest("base64url");
  return cached(`product-facets:${key}`, async () => {
    const eligibility = eligibleProductsSql(country.id, ctx);
    const historySince = addDays(new Date(), -45);
    const publishedSources = Prisma.join(PUBLISHED_PRICE_SOURCES.map((source) => Prisma.sql`${source}`));
    const rows = await db.$queryRaw<ProductFacetSqlRow[]>(Prisma.sql`
      WITH scoped AS MATERIALIZED (${eligibility}),
      latest_provider AS (
        SELECT DISTINCT ON (listing."id")
          listing."productId" AS product_id,
          price."price" AS price,
          price."inStock" AS in_stock
        FROM "Listing" listing
        JOIN scoped ON scoped."id" = listing."productId"
        JOIN "Shop" shop ON shop."id" = listing."shopId" AND shop."status" = 'ACTIVE'
        JOIN "PriceRecord" price ON price."listingId" = listing."id"
        WHERE listing."status" = 'ACTIVE'
          AND shop."countryId" = ${country.id}
          AND price."recordedAt" >= ${historySince}
          AND price."source" IN (${publishedSources})
        ORDER BY listing."id", price."recordedAt" DESC
      ),
      best_provider AS (
        SELECT latest_provider.product_id, MIN(latest_provider.price) AS best_price
        FROM latest_provider
        WHERE latest_provider.in_stock
        GROUP BY latest_provider.product_id
      ),
      shop_facets AS (
        SELECT
          shop."slug" AS slug,
          shop."name" AS name,
          shop."color" AS color,
          COUNT(DISTINCT listing."productId")::int AS count
        FROM "Listing" listing
        JOIN scoped ON scoped."id" = listing."productId"
        JOIN "Shop" shop ON shop."id" = listing."shopId" AND shop."status" = 'ACTIVE'
        WHERE listing."status" = 'ACTIVE'
          AND shop."countryId" = ${country.id}
        GROUP BY shop."id", shop."slug", shop."name", shop."color"
      ),
      brand_facets AS (
        SELECT product."brand" AS name, COUNT(*)::int AS count
        FROM "Product" product
        JOIN scoped ON scoped."id" = product."id"
        WHERE product."brand" IS NOT NULL AND product."brand" <> ''
        GROUP BY product."brand"
      ),
      unit_facets AS (
        SELECT product."unit" AS name, COUNT(*)::int AS count
        FROM "Product" product
        JOIN scoped ON scoped."id" = product."id"
        GROUP BY product."unit"
      )
      SELECT
        'summary'::text AS kind,
        NULL::text AS slug,
        NULL::text AS name,
        NULL::text AS color,
        COUNT(scoped."id")::int AS count,
        MIN(best_provider.best_price) AS price_min,
        MAX(best_provider.best_price) AS price_max
      FROM scoped
      LEFT JOIN best_provider ON best_provider.product_id = scoped."id"
      UNION ALL
      SELECT 'shop', shop_facets.slug, shop_facets.name, shop_facets.color, shop_facets.count, NULL, NULL
      FROM shop_facets
      UNION ALL
      SELECT 'brand', NULL, brand_facets.name, NULL, brand_facets.count, NULL, NULL
      FROM brand_facets
      UNION ALL
      SELECT 'unit', NULL, unit_facets.name, NULL, unit_facets.count, NULL, NULL
      FROM unit_facets
    `);
    const summary = rows.find((row) => row.kind === "summary");
    const shops = rows
      .filter((row) => row.kind === "shop" && row.slug && row.name && row.color)
      .map((row) => ({ slug: row.slug!, name: row.name!, color: row.color!, count: Number(row.count) }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const brands = rows
      .filter((row) => row.kind === "brand" && row.name)
      .map((row) => ({ name: row.name!, count: Number(row.count) }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 14);
    const units = rows
      .filter((row) => row.kind === "unit" && row.name)
      .map((row) => ({ name: row.name!, count: Number(row.count) }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 14);
    return {
      shops,
      shopsTotal: shops.length,
      brands,
      units,
      priceMin: summary?.price_min == null ? null : Math.floor(summary.price_min),
      priceMax: summary?.price_max == null ? null : Math.ceil(summary.price_max),
      totalProducts: Number(summary?.count ?? 0),
    };
  });
}

// ---------------------------------------------------------------------------
// Product detail (SEO page + modal quick view)
// ---------------------------------------------------------------------------
export type ProviderRow = {
  shop: ShopBrief;
  price: number;
  prevPrice: number | null;
  day: string;
  inStock: boolean;
  url: string | null;
  series: { d: string; v: number }[];
};

export type ReportRow = {
  id: string;
  userName: string;
  reporterLevel: string | null; // community trust badge (TRUSTED / TOP / …)
  shopName: string | null;
  price: number;
  channel: string;
  storeName: string | null;
  location: string | null;
  note: string | null;
  createdAt: string;
};

export type TraceEvent = {
  id: string;
  kind: "SYNC" | "COMMUNITY";
  day: string; // YYYY-MM-DD
  shopName: string | null;
  from: number | null;
  to: number;
  inStock: boolean;
  url: string | null;
  userName: string | null;
  channel: string | null;
  location: string | null;
  syncMode: string | null;
  createdAt: string;
};

export type ProductDetail = {
  product: {
    id: string;
    slug: string;
    name: string;
    brand: string | null;
    unit: string;
    emoji: string;
    imageUrl: string | null;
    unitPriceLabel: string | null;
    description: string | null;
    note: string | null;
    origin: string;
    categorySlug: string;
    categoryName: string;
    categoryEmoji: string;
    subSlug: string | null;
    subName: string | null;
    firstTracked: string | null;
    listedByName: string | null;
  };
  providers: ProviderRow[];
  bestPrice: number | null;
  bestShop: ShopBrief | null;
  bestInStock: boolean;
  low30: number | null;
  high30: number | null;
  dayChange: number | null;
  dayPct: number | null;
  weekPct: number | null;
  providerCount: number;
  consensus: Consensus;
  consensusWindow: number;
  reports: ReportRow[];
  communitySeries: { d: string; v: number }[];
  bestSeries: { d: string; v: number }[];
  related: ProductCard[];
  reportCount: number;
  metrics: { views: number; linkOpens: number } | null;
  watchers: number;
  isWatched: boolean; // current user has this product favorited
  viewerTarget: number | null; // current user's target-price alert for this product
  trace: TraceEvent[]; // price trail — how the price got here (transparency)
  // subcategory-level META (from the product meta map) — powers the "About /
  // details" panel: canonical units, known brands, keywords and the sanity
  // price range for this subcategory
  meta: {
    units: string[];
    brands: string[];
    keywords: string[];
    priceMin: number | null;
    priceMax: number | null;
  } | null;
  classification: {
    generic: { slug: string; name: string; path: string; trendName: string } | null;
    features: { key: string; value: string }[];
  } | null;
  countryComparisons: {
    countrySlug: string;
    countryName: string;
    countryFlag: string;
    currency: string;
    currencySymbol: string;
    productSlug: string;
    bestPrice: number | null;
    bestShopName: string | null;
    providerCount: number;
    observedAt: string | null;
    conversion: {
      targetCurrency: string;
      targetSymbol: string;
      value: number;
      rate: number;
      source: string;
      sourceUrl: string;
      observedAt: string;
      stale: boolean;
    } | null;
  }[];
};

export type ProductMetadataSummary = {
  slug: string;
  name: string;
  unit: string;
  description: string | null;
  bestPrice: number | null;
  bestShopName: string | null;
  providerCount: number;
  reportCount: number;
};

/** Small metadata projection that avoids building a country's full market model. */
export const getProductMetadataSummary = requestCache(async (
  countryId: string,
  slug: string,
): Promise<ProductMetadataSummary | null> => {
  const reportSince = addDays(new Date(), -35);
  const product = await db.product.findFirst({
    where: { countryId, slug, status: { not: "HIDDEN" } },
    select: {
      slug: true, name: true, unit: true, description: true,
      listings: {
        where: { status: "ACTIVE", shop: { status: "ACTIVE" } },
        select: {
          shop: { select: { name: true } },
          priceRecords: {
            where: { source: { in: [...PUBLISHED_PRICE_SOURCES] }, recordedAt: { gte: publishedPriceCutoff() } },
            orderBy: { recordedAt: "desc" },
            take: 1,
            select: { price: true, inStock: true },
          },
        },
      },
      _count: { select: { reports: { where: { createdAt: { gte: reportSince } } } } },
    },
  });
  if (!product) return null;
  const current = product.listings.flatMap((listing) => listing.priceRecords.map((record) => ({ ...record, shopName: listing.shop.name })));
  const available = current.filter((record) => record.inStock).sort((a, b) => a.price - b.price);
  return {
    slug: product.slug,
    name: product.name,
    unit: product.unit,
    description: product.description,
    bestPrice: available[0]?.price ?? null,
    bestShopName: available[0]?.shopName ?? null,
    providerCount: current.length,
    reportCount: product._count.reports,
  };
});

export async function getProductDetail(
  country: CountryRow,
  slug: string,
  consensusWindow = 30,
  viewerId?: string
): Promise<ProductDetail | null> {
  const detail = await getPublicProductDetail(country, slug, consensusWindow);
  if (!detail || !viewerId) return detail;
  const viewerFav = await db.favorite.findUnique({
    where: { userId_productId: { userId: viewerId, productId: detail.product.id } },
    select: { targetPrice: true },
  });
  return { ...detail, isWatched: Boolean(viewerFav), viewerTarget: viewerFav?.targetPrice ?? null };
}

// getCountry supplies the shared country object to metadata and page rendering.
// Memoize only public detail for that render; viewer state stays outside it.
const getPublicProductDetail = requestCache(async (
  country: CountryRow,
  slug: string,
  consensusWindow: number,
): Promise<ProductDetail | null> => {
  const target = await db.product.findFirst({
    where: {
      countryId: country.id, slug, status: { not: "HIDDEN" },
      listings: { some: { status: "ACTIVE", shop: { status: "ACTIVE", countryId: country.id }, priceRecords: { some: { source: { in: [...PUBLISHED_PRICE_SOURCES] } } } } },
    },
    select: { id: true, categoryId: true },
  });
  if (!target) return null;
  const relatedIds = await db.product.findMany({
    where: { countryId: country.id, categoryId: target.categoryId, status: "ACTIVE", id: { not: target.id }, listings: { some: { status: "ACTIVE", shop: { status: "ACTIVE", countryId: country.id }, priceRecords: { some: { source: { in: [...PUBLISHED_PRICE_SOURCES] } } } } } },
    select: { id: true },
  });
  // Detail needs the selected product and same-leaf related cards, not every
  // product/listing/history row in the country.
  const data = await loadCountryData(country.id, [target.id, ...relatedIds.map((row) => row.id)]);
  const product = data.products.find((p) => p.slug === slug && p.status !== "HIDDEN");
  if (!product) return null;
  const axis = data.axis;

  const providerOffers: ProviderRow[] = product.listings
    .map((l) => {
      const latest = latestOf(l);
      if (!latest || !isPublishedPriceFresh(latest.day)) return null;
      const prevIdx = l.days.length - 2;
      const prevDay = prevIdx >= 0 ? l.days[prevIdx] : null;
      const prevRecord = prevDay ? l.series.get(prevDay)! : null;
      const prevPrice = prevRecord?.inStock ? prevRecord.price : null;
      const series: { d: string; v: number }[] = [];
      for (const day of axis) {
        const p = priceOn(l, day);
        if (p != null) series.push({ d: day, v: p });
      }
      return {
        shop: l.shop,
        price: latest.price,
        prevPrice,
        day: latest.day,
        inStock: latest.inStock,
        url: l.url,
        series,
      } satisfies ProviderRow;
    })
    .filter((x): x is ProviderRow => x != null);

  // A shop can expose the same exact item through more than one source URL
  // (for example a list-page card and a detail page). Keep those raw listings
  // and observations for auditability, but expose one deterministic supplier
  // offer in the public product projection: prefer in-stock, then the lowest
  // current price, then the stable URL tie-breaker.
  const providerByShop = new Map<string, ProviderRow>();
  for (const offer of providerOffers) {
    const key = offer.shop.id;
    const current = providerByShop.get(key);
    if (!current ||
      (offer.inStock && !current.inStock) ||
      (offer.inStock === current.inStock && (offer.price < current.price ||
        (offer.price === current.price && (offer.url ?? "").localeCompare(current.url ?? "") < 0)))) {
      providerByShop.set(key, offer);
    }
  }
  const providers = [...providerByShop.values()].sort((a, b) => a.price - b.price || a.shop.name.localeCompare(b.shop.name));

  const inStockPool = providers.filter((p) => p.inStock);
  const best = inStockPool[0] ?? null;

  const card = toCard(product, data, axis, consensusWindow, country.currencySymbol);

  const productReports = data.reportsByProduct.get(product.id) ?? [];
  const shopById = new Map(data.shops.map((s) => [s.id, s]));
  const trust = await getReporterTrust(country);
  const reports: ReportRow[] = productReports.slice(0, 12).map((r) => ({
    id: r.id,
    userName: r.userName,
    reporterLevel: trust.get(r.userId)?.level ?? null,
    shopName: r.shopId ? shopById.get(r.shopId)?.name ?? null : null,
    price: r.price,
    channel: r.channel,
    storeName: r.storeName,
    location: r.location,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
  }));

  // community daily mode series (for the chart overlay)
  const communitySeries: { d: string; v: number }[] = [];
  for (const day of axis) {
    const dayStart = new Date(day + "T00:00:00Z").getTime();
    const dayEnd = dayStart + 24 * 3600 * 1000;
    const rows = productReports.filter(
      (r) => r.createdAt.getTime() >= dayStart && r.createdAt.getTime() < dayEnd
    );
    if (!rows.length) continue;
    const counts = new Map<number, number>();
    for (const r of rows) {
      const k = Math.round(r.price);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    let mode = 0, bestC = -1;
    for (const [price, count] of counts) {
      if (count > bestC) { mode = price; bestC = count; }
    }
    communitySeries.push({ d: day, v: mode });
  }

  const listedBy = product.origin === "COMMUNITY"
    ? await db.user.findFirst({ where: { listedProducts: { some: { id: product.id } } }, select: { name: true } })
    : null;

  // impression matrix + watch state
  const [metricRow, watchers] = await Promise.all([
    db.productMetric.findUnique({ where: { productId: product.id } }),
    db.favorite.count({ where: { productId: product.id } }),
  ]);

  // price trail — every sync price CHANGE + every community report (transparency):
  // shows exactly how the price reached today's number, with backlinks to sources.
  const trace: TraceEvent[] = [];
  for (const l of product.listings) {
    let prev: number | null = null;
    for (const day of l.days) {
      const rec = l.series.get(day)!;
      if (prev == null || rec.price !== prev) {
        trace.push({
          id: `sync-${l.listingId}-${day}`,
          kind: "SYNC",
          day,
          shopName: l.shop.name,
          from: prev,
          to: rec.price,
          inStock: rec.inStock,
          url: l.url,
          userName: null,
          channel: null,
          location: null,
          syncMode: null,
          createdAt: day,
        });
      }
      prev = rec.price;
    }
  }
  for (const r of productReports) {
    trace.push({
      id: `rep-${r.id}`,
      kind: "COMMUNITY",
      day: r.createdAt.toISOString().slice(0, 10),
      shopName: null,
      from: null,
      to: r.price,
      inStock: true,
      url: null,
      userName: r.userName,
      channel: r.channel,
      location: r.storeName ?? r.location,
      syncMode: null,
      createdAt: r.createdAt.toISOString(),
    });
  }
  trace.sort((a, b) => (a.day === b.day ? b.createdAt.localeCompare(a.createdAt) : b.day.localeCompare(a.day)));
  const traceLimited = trace.slice(0, 40);

  // subcategory-level meta for the details panel
  const metaRow = await db.categoryMeta.findFirst({
    where: { category: { slug: product.leafSlug, countryId: country.id } },
  });
  let meta: ProductDetail["meta"] = null;
  if (metaRow) {
    const parse = (raw: string | null): string[] => {
      try {
        const arr = JSON.parse(raw ?? "[]");
        return Array.isArray(arr) ? arr.map(String).slice(0, 6) : [];
      } catch {
        return [];
      }
    };
    meta = {
      units: parse(metaRow.units),
      brands: parse(metaRow.brands),
      keywords: parse(metaRow.keywords),
      priceMin: metaRow.priceMin,
      priceMax: metaRow.priceMax,
    };
  }

  const identityMeta = product.canonicalProductId
    ? await db.productIdentity.findUnique({
      where: { id: product.canonicalProductId },
      select: {
        genericProduct: {
          select: {
            slug: true, name: true,
            parent: { select: { slug: true, name: true, parent: { select: { slug: true, name: true } } } },
          },
        },
        features: {
          orderBy: [{ key: "asc" }, { source: "asc" }, { createdAt: "asc" }],
          select: { key: true, value: true, source: true },
        },
      },
    })
    : null;
  const genericLeaf = identityMeta?.genericProduct ?? null;
  const genericNames = genericLeaf
    ? [genericLeaf.parent?.parent?.name, genericLeaf.parent?.name, genericLeaf.name].filter((value): value is string => Boolean(value))
    : [];
  const featurePriority = new Map([["ADMIN", 3], ["PROVIDER", 2], ["COMMUNITY", 1]]);
  const featureByKey = new Map<string, { key: string; value: string; priority: number }>();
  for (const feature of identityMeta?.features ?? []) {
    const priority = featurePriority.get(feature.source) ?? 0;
    if ((featureByKey.get(feature.key)?.priority ?? -1) < priority) {
      featureByKey.set(feature.key, { key: feature.key, value: feature.value, priority });
    }
  }
  const classification: ProductDetail["classification"] = identityMeta
    ? {
      generic: genericLeaf ? {
        slug: genericLeaf.slug,
        name: genericLeaf.name,
        path: genericNames.join(" > "),
        trendName: genericLeaf.parent?.parent?.name ?? genericLeaf.parent?.name ?? genericLeaf.name,
      } : null,
      features: [...featureByKey.values()].map(({ key, value }) => ({ key, value })),
    }
    : null;

  const dayKeys = product.listings.flatMap((l) => l.days).sort();
  const firstTracked = dayKeys.length ? dayKeys[0] : null;

  const relatedCards = data.products
    .filter((p) => p.id !== product.id && p.leafSlug === product.leafSlug && p.status === "ACTIVE")
    .map((p) => toCard(p, data, axis, consensusWindow, country.currencySymbol))
    .sort((a, b) => (b.consensus?.count ?? 0) - (a.consensus?.count ?? 0))
    .slice(0, 5);

  const countryComparisons: ProductDetail["countryComparisons"] = [];
  if (product.canonicalProductId) {
    const fxSnapshot = await db.exchangeRateSnapshot.findFirst({ orderBy: { observedAt: "desc" } });
    const fxRates = fxSnapshot && fxSnapshot.rates && typeof fxSnapshot.rates === "object" ? fxSnapshot.rates as Record<string, unknown> : null;
    const fxStale = !fxSnapshot || Date.now() - fxSnapshot.observedAt.getTime() > 48 * 3_600_000;
    const targetRate = fxRates?.[country.currency];
    const variants = await db.product.findMany({
      where: { canonicalProductId: product.canonicalProductId, status: "ACTIVE" },
      select: { id: true, slug: true, country: { select: { id: true, slug: true, name: true, flag: true, currency: true, currencySymbol: true, active: true } } },
      orderBy: { country: { sortOrder: "asc" } },
    });
    const activeVariants = variants.filter((entry) => entry.country.active);
    const countryData = new Map(await Promise.all(
      [...new Set(activeVariants.map((entry) => entry.country.id))].map(async (countryId) => [
        countryId,
        countryId === country.id
          ? data
          : await loadCountryData(countryId, activeVariants.filter((variant) => variant.country.id === countryId).map((variant) => variant.id)),
      ] as const),
    ));
    for (const variant of activeVariants) {
      const variantData = countryData.get(variant.country.id)!;
      const aggregate = variantData.products.find((entry) => entry.id === variant.id);
      if (!aggregate) continue;
      if (!aggregate.listings.some((listing) => listing.days.length > 0)) continue;
      const card = toCard(aggregate, variantData, variantData.axis, consensusWindow, variant.country.currencySymbol);
      const latestDays = aggregate.listings.flatMap((listing) => listing.days).sort();
      const sourceRate = fxRates?.[variant.country.currency];
      const rate = typeof sourceRate === "number" && typeof targetRate === "number" && sourceRate > 0 && targetRate > 0 ? targetRate / sourceRate : null;
      countryComparisons.push({
        countrySlug: variant.country.slug,
        countryName: variant.country.name,
        countryFlag: variant.country.flag,
        currency: variant.country.currency,
        currencySymbol: variant.country.currencySymbol,
        productSlug: variant.slug,
        bestPrice: card.bestPrice,
        bestShopName: card.bestShop?.name ?? null,
        providerCount: card.providerCount,
        observedAt: latestDays.at(-1) ?? null,
        conversion: !fxStale && rate != null && card.bestPrice != null && fxSnapshot
          ? { targetCurrency: country.currency, targetSymbol: country.currencySymbol, value: card.bestPrice * rate, rate, source: fxSnapshot.source, sourceUrl: fxSnapshot.sourceUrl, observedAt: fxSnapshot.observedAt.toISOString(), stale: false }
          : null,
      });
    }
  }

  return {
    product: {
      id: product.id,
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      unit: product.unit,
      emoji: product.emoji,
      imageUrl: product.imageUrl,
      unitPriceLabel: card.unitPriceLabel,
      description: product.description,
      note: product.note,
      origin: product.origin,
      categorySlug: product.categorySlug,
      categoryName: product.categoryName,
      categoryEmoji: product.categoryEmoji,
      subSlug: product.subSlug,
      subName: product.subName,
      firstTracked,
      listedByName: listedBy?.name ?? null,
    },
    providers,
    bestPrice: best?.price ?? null,
    bestShop: best?.shop ?? null,
    bestInStock: best?.inStock ?? false,
    low30: card.low30,
    high30: card.high30,
    dayChange: card.dayChange,
    dayPct: card.dayPct,
    weekPct: card.weekPct,
    providerCount: providers.length,
    consensus: card.consensus,
    consensusWindow,
    reports,
    communitySeries,
    bestSeries: card.spark,
    related: relatedCards,
    reportCount: productReports.length,
    metrics: metricRow ? { views: metricRow.views, linkOpens: metricRow.linkOpens } : null,
    watchers,
    isWatched: false,
    viewerTarget: null,
    trace: traceLimited,
    meta,
    classification,
    countryComparisons,
  };
});

// ---------------------------------------------------------------------------
// Price changes (date-wise)
// ---------------------------------------------------------------------------
export type ChangeRow = {
  productId: string;
  productSlug: string;
  productName: string;
  emoji: string;
  unit: string;
  categorySlug: string;
  categoryName: string;
  shop: ShopBrief;
  from: number;
  to: number;
  change: number;
  pct: number;
};

export async function getPriceChanges(
  country: CountryRow,
  opts: { date?: string; dir?: "all" | "up" | "down"; category?: string; mode?: "day" | "range"; from?: string; to?: string },
  limit = 200
): Promise<{ date: string; from: string; to: string; mode: "day" | "range"; rows: ChangeRow[]; ups: number; downs: number; flats: number; availableDates: string[] }> {
  return cached(`price-changes:${country.id}:${createHash("sha256").update(JSON.stringify([opts, limit])).digest("base64url")}`,
    () => loadTargetedPriceChanges(country.id, opts, limit));
}

// ---------------------------------------------------------------------------
// Trends
// ---------------------------------------------------------------------------
export type TrendMover = {
  groupKey: string;
  genericSlug: string | null;
  name: string;
  emoji: string;
  dayPct: number;
  product: ProductCard;
};

export type TrendsData = {
  marketIndex: { d: string; v: number }[];
  categoryIndexes: { slug: string; name: string; emoji: string; series: { d: string; v: number }[]; change7: number | null; count: number }[];
  /** Exact representative cards retained for home-page and detail drill-down compatibility. */
  moversUp: ProductCard[];
  moversDown: ProductCard[];
  /** Generic-first mover rows used on the trends surface. */
  moverGroupsUp: TrendMover[];
  moverGroupsDown: TrendMover[];
  volatile: { groupKey: string; genericSlug: string | null; name: string; slug: string; productName: string; emoji: string; vol: number; unit: string }[];
  shopIndexes: { name: string; slug: string; color: string; series: { d: string; v: number }[]; change7: number | null; listings: number }[];
  stats: { products: number; trendGroups: number; genericGroups: number; groupedProducts: number; dropping: number; rising: number; avgDayPct: number | null };
};

function pctChangeLast(series: { d: string; v: number }[], span: number): number | null {
  if (series.length < 2) return null;
  const last = series[series.length - 1].v;
  const target = series.length >= span + 1 ? series[series.length - 1 - span].v : series[0].v;
  if (!target) return null;
  return ((last - target) / target) * 100;
}

function indexSeries(input: { d: string; v: number }[][]): { d: string; v: number }[] {
  // normalized index (first common day = 100), only days where >=1 series has data
  const byDay = new Map<string, number[]>();
  for (const s of input) {
    for (const point of s) {
      const arr = byDay.get(point.d) ?? [];
      arr.push(point.v);
      byDay.set(point.d, arr);
    }
  }
  const days = [...byDay.keys()].sort();
  if (!days.length) return [];
  const baseVals = byDay.get(days[0])!;
  const base = baseVals.reduce((a, b) => a + b, 0) / baseVals.length;
  if (!base) return [];
  return days.map((d) => ({
    d,
    v: +(byDay.get(d)!.reduce((a, b) => a + b, 0) / byDay.get(d)!.length / base * 100).toFixed(2),
  }));
}

export async function getTrends(country: CountryRow, consensusWindow = 30): Promise<TrendsData> {
  return cached(`trends-read:${country.id}:${consensusWindow}`, async () => {
    const read = await loadTargetedTrendRead(country.id);
    const moverIds = [...new Set([...read.moverUpIds, ...read.moverDownIds])];
    const data = moverIds.length ? await loadCountryData(country.id, moverIds) : null;
    const cardsById = new Map((data?.products ?? []).map((product) => [
      product.id,
      toCard(product, data!, data!.axis, consensusWindow, country.currencySymbol),
    ]));
    const hydrateMoverGroups = (groups: typeof read.moverGroupsUp): TrendMover[] => groups.flatMap((group) => {
      const product = cardsById.get(group.representativeProductId);
      return product ? [{
        groupKey: group.groupKey,
        genericSlug: group.genericSlug,
        name: group.name,
        emoji: group.emoji,
        dayPct: group.dayPct,
        product,
      }] : [];
    });
    return {
      marketIndex: read.marketIndex,
      categoryIndexes: read.categoryIndexes,
      moversUp: read.moverUpIds.flatMap((id) => cardsById.has(id) ? [cardsById.get(id)!] : []),
      moversDown: read.moverDownIds.flatMap((id) => cardsById.has(id) ? [cardsById.get(id)!] : []),
      moverGroupsUp: hydrateMoverGroups(read.moverGroupsUp),
      moverGroupsDown: hydrateMoverGroups(read.moverGroupsDown),
      volatile: read.volatile,
      shopIndexes: read.shopIndexes,
      stats: read.stats,
    };
  });
}

// ---------------------------------------------------------------------------
// Country home
// ---------------------------------------------------------------------------
export type HomeData = {
  stats: { products: number; shops: number; todayUpdates: number; reports30: number };
  bestPicks: ProductCard[];
  drops: ProductCard[];
  trending: ProductCard[]; // impression matrix — most viewed right now
  marketIndex: { d: string; v: number }[];
  marketChange7: number | null;
  categoryHeat: { slug: string; name: string; emoji: string; change7: number | null; count: number }[];
  communityPulse: {
    id: string;
    userName: string;
    productName: string;
    productSlug: string;
    emoji: string;
    price: number;
    note: string | null;
    createdAt: string;
  }[];
  topConsensus: ProductCard[];
  categories: { slug: string; name: string; emoji: string; count: number }[];
  exchange: { open: number; bids: number; producers: number } | null;
};

export async function getHomeData(country: CountryRow, consensusWindow = 30): Promise<HomeData> {
  return cached(`home:${country.id}:${consensusWindow}`, () => loadHomeDataTargeted(country, consensusWindow), 30_000);
}

async function loadHomeDataTargeted(country: CountryRow, consensusWindow: number): Promise<HomeData> {
  const reportSince = addDays(new Date(), -35);
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const todayEnd = addDays(todayStart, 1);
  const publishedSources = Prisma.join(PUBLISHED_PRICE_SOURCES.map((source) => Prisma.sql`${source}`));
  const [trends, best, popular, consensus, categories, shops, reports, reports30, todayUpdates] = await Promise.all([
    getTrends(country, consensusWindow),
    getProductCards(country, { sort: "best-picks", inStock: true, perPage: 6 }, consensusWindow),
    getProductCards(country, { sort: "popular", perPage: 6 }, consensusWindow),
    getProductCards(country, { sort: "community", hasCommunity: true, perPage: 3 }, consensusWindow),
    getCategoryTree(country),
    db.shop.count({ where: { countryId: country.id, status: "ACTIVE", listings: { some: { status: "ACTIVE" } } } }),
    db.userReport.findMany({
      where: { product: { countryId: country.id }, createdAt: { gte: reportSince } },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, user: { select: { name: true } }, product: { select: { name: true, slug: true, emoji: true } }, price: true, note: true, createdAt: true },
    }),
    db.userReport.count({ where: { product: { countryId: country.id }, createdAt: { gte: reportSince } } }),
    db.$queryRaw<Array<{ count: bigint | number }>>(Prisma.sql`
      SELECT COUNT(DISTINCT listing."id")::int AS count
      FROM "Listing" listing
      JOIN "Shop" shop ON shop."id" = listing."shopId"
      JOIN "PriceRecord" price ON price."listingId" = listing."id"
      JOIN "Product" product ON product."id" = listing."productId"
      WHERE listing."status" = 'ACTIVE' AND shop."status" = 'ACTIVE' AND shop."countryId" = ${country.id}
        AND product."status" = 'ACTIVE' AND price."recordedAt" >= ${todayStart} AND price."recordedAt" < ${todayEnd}
        AND price."source" IN (${publishedSources})
    `),
  ]);
  const categoryHeat = categories.map((category) => {
    const trend = trends.categoryIndexes.find((item) => item.slug === category.slug);
    return { slug: category.slug, name: category.name, emoji: category.emoji, change7: trend?.change7 ?? null, count: category.count };
  }).sort((a, b) => (b.change7 ?? -999) - (a.change7 ?? -999));
  return {
    stats: {
      products: trends.stats.products,
      shops,
      todayUpdates: Number(todayUpdates[0]?.count ?? 0),
      reports30: reports30,
    },
    bestPicks: best.items,
    drops: trends.moversDown,
    trending: popular.items.filter((item) => (item.views ?? 0) > 0).slice(0, 6),
    marketIndex: trends.marketIndex,
    marketChange7: pctChangeLast(trends.marketIndex, 7),
    categoryHeat,
    communityPulse: reports.map((report) => ({
      id: report.id, userName: report.user.name, productName: report.product.name,
      productSlug: report.product.slug, emoji: report.product.emoji, price: report.price,
      note: report.note, createdAt: report.createdAt.toISOString(),
    })),
    topConsensus: consensus.items,
    categories: categories.map((category) => ({ slug: category.slug, name: category.name, emoji: category.emoji, count: category.count })).sort((a, b) => b.count - a.count),
    exchange: null,
  };
}

async function loadHomeData(country: CountryRow, consensusWindow = 30): Promise<HomeData> {
  const data = await loadCountryData(country.id);
  const axis = data.axis;
  const cards = data.products.filter((p) => p.status === "ACTIVE").map((p) => toCard(p, data, axis, consensusWindow, country.currencySymbol));

  const today = axis[axis.length - 1];
  const todayUpdates = data.products.reduce(
    (acc, p) => acc + p.listings.filter((l) => l.series.has(today)).length,
    0
  );

  // best picks: close to 30d low OR dropping today, in stock
  const score = (c: ProductCard) => {
    const nearLow = c.low30 && c.bestPrice ? ((c.low30 - c.bestPrice) / c.low30) * 100 : 0;
    return nearLow * 2 + Math.max(0, -(c.dayPct ?? 0)) + (c.consensus ? 3 : 0);
  };
  const bestPicks = [...cards]
    .filter((c) => c.bestPrice != null && (c.bestInStock || c.providerCount > 0))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 6);

  const drops = [...cards]
    .filter((c) => (c.dayPct ?? 0) < -0.1)
    .sort((a, b) => (a.dayPct ?? 0) - (b.dayPct ?? 0))
    .slice(0, 6);

  // trending: most viewed (impression matrix)
  const trending = [...cards]
    .filter((c) => (c.views ?? 0) > 0)
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
    .slice(0, 6);

  const marketIndex = indexSeries(cards.map((c) => c.spark));

  const catCount = new Map<string, number>();
  for (const c of cards) catCount.set(c.categorySlug, (catCount.get(c.categorySlug) ?? 0) + 1);

  const trendsCats = new Map<string, { name: string; emoji: string; series: { d: string; v: number }[] }>();
  const seriesByCat = new Map<string, { d: string; v: number }[][]>();
  for (const p of data.products.filter((p) => p.status === "ACTIVE")) {
    const arr = seriesByCat.get(p.categorySlug) ?? [];
    arr.push(bestSeriesFor(p, axis));
    seriesByCat.set(p.categorySlug, arr);
    const cat = p.categorySlug;
    if (!trendsCats.has(cat)) trendsCats.set(cat, { name: p.categoryName, emoji: p.categoryEmoji, series: [] });
  }
  const categoryHeat = [...trendsCats.entries()].map(([slug, meta]) => {
    const series = indexSeries(seriesByCat.get(slug) ?? []);
    return { slug, name: meta.name, emoji: meta.emoji, change7: pctChangeLast(series, 7), count: catCount.get(slug) ?? 0 };
  }).sort((a, b) => (b.change7 ?? -999) - (a.change7 ?? -999));

  const shopById = new Map(data.shops.map((s) => [s.id, s]));
  const prodById = new Map(data.products.map((p) => [p.id, p]));
  const communityPulse = data.reports.slice(0, 6).map((r) => {
    const p = prodById.get(r.productId)!;
    return {
      id: r.id,
      userName: r.userName,
      productName: p.name,
      productSlug: p.slug,
      emoji: p.emoji,
      price: r.price,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
    };
  });

  const topConsensus = [...cards]
    .filter((c) => c.consensus)
    .sort((a, b) => (b.consensus?.count ?? 0) - (a.consensus?.count ?? 0))
    .slice(0, 3);

  const categories = [...trendsCats.entries()]
    .map(([slug, meta]) => ({ slug, name: meta.name, emoji: meta.emoji, count: catCount.get(slug) ?? 0 }))
    .sort((a, b) => b.count - a.count);

  return {
    stats: {
      products: cards.length,
      shops: data.shops.length,
      todayUpdates,
      reports30: data.reports.length,
    },
    bestPicks,
    drops,
    trending,
    marketIndex,
    marketChange7: pctChangeLast(marketIndex, 7),
    categoryHeat,
    communityPulse,
    topConsensus,
    categories,
    exchange: null, // filled by the page via getExchangeSummary
  };
}

// ---------------------------------------------------------------------------
// Shops overview
// ---------------------------------------------------------------------------
export type ShopOverview = ShopBrief & {
  siteCategory: string;
  status: string;
  listings: number;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  avgVsMarket: number | null; // avg % vs market best across shared products
  country: string;
};

export async function getShopsOverview(country: CountryRow): Promise<ShopOverview[]> {
  const data = await loadCountryData(country.id);
  const shops = await db.shop.findMany({
    where: { countryId: country.id, status: "ACTIVE" },
    orderBy: { name: "asc" },
  });
  const liveRuns = shops.length ? await db.syncRun.findMany({
    where: { shopId: { in: shops.map((shop) => shop.id) }, mode: "live", trigger: { not: "SEED" } },
    orderBy: { startedAt: "desc" },
    select: { shopId: true, startedAt: true, status: true },
  }) : [];
  const latestLiveRun = new Map<string, { startedAt: Date; status: string }>();
  for (const run of liveRuns) {
    if (!latestLiveRun.has(run.shopId)) latestLiveRun.set(run.shopId, run);
  }

  // avg price vs market best
  const relByShop = new Map<string, number[]>();
  for (const p of data.products.filter((p) => p.status === "ACTIVE" && p.listings.length > 1)) {
    const latest = p.listings
      .map((l) => ({ shopId: l.shop.id, price: latestOf(l)?.price ?? null, inStock: latestOf(l)?.inStock ?? false }))
      .filter((x): x is { shopId: string; price: number; inStock: boolean } => x.price != null && x.inStock);
    if (!latest.length) continue;
    const market = Math.min(...latest.map((x) => x.price));
    if (!Number.isFinite(market) || market <= 0) continue;
    for (const x of latest) {
      const arr = relByShop.get(x.shopId) ?? [];
      arr.push(((x.price - market) / market) * 100);
      relByShop.set(x.shopId, arr);
    }
  }

  return shops.map((s) => {
    const liveRun = latestLiveRun.get(s.id);
    const listings = data.products.reduce(
      (acc, p) => acc + p.listings.filter((l) => l.shop.id === s.id).length,
      0
    );
    const rel = relByShop.get(s.id);
    return {
      id: s.id,
      key: s.key,
      slug: s.slug,
      name: s.name,
      tagline: s.tagline,
      color: s.color,
      website: s.website,
      deliveryMode: s.deliveryMode,
      deliveryAmount: s.deliveryAmount,
      deliveryMinOrder: s.deliveryMinOrder,
      deliveryFreeOver: s.deliveryFreeOver,
      deliveryNote: s.deliveryNote,
      siteCategory: s.siteCategory,
      status: s.status,
      listings,
      lastSyncAt: liveRun?.startedAt.toISOString() ?? null,
      lastSyncStatus: liveRun?.status ?? null,
      avgVsMarket: rel && rel.length ? +(rel.reduce((a, b) => a + b, 0) / rel.length).toFixed(1) : null,
      country: country.slug,
    };
  });
}

// ---------------------------------------------------------------------------
// Search (header autocomplete)
// ---------------------------------------------------------------------------
export async function searchProducts(
  country: CountryRow,
  q: string,
  limit = 8
): Promise<{ slug: string; name: string; emoji: string; imageUrl: string | null; unit: string; categoryName: string; bestPrice: number | null; bestShop: string | null }[]> {
  if (!q.trim()) return [];
  const { items } = await getProductCards(country, { q, perPage: limit + 4 });
  return items.slice(0, limit).map((c) => ({
    slug: c.slug,
    name: c.name,
    emoji: c.emoji,
    imageUrl: c.imageUrl,
    unit: c.unit,
    categoryName: c.subName ? `${c.categoryName} › ${c.subName}` : c.categoryName,
    bestPrice: c.bestPrice,
    bestShop: c.bestShop?.name ?? null,
  }));
}

// ---------------------------------------------------------------------------
// Category directory tree (top categories → subcategories, with product
// counts and meta-map chips) — powers the mega menu and the directory UI.
// ---------------------------------------------------------------------------
export type CategoryNode = {
  slug: string;
  name: string;
  emoji: string;
  count: number;
  units: string[]; // meta chips
  brands: string[]; // meta chips
  subs: { slug: string; name: string; emoji: string; count: number; units: string[]; brands: string[] }[];
};

export async function getCategoryTree(country: CountryRow): Promise<CategoryNode[]> {
  return cached(`category-tree:${country.id}`, () => loadCategoryTree(country), 30_000);
}

async function loadCategoryTree(country: CountryRow): Promise<CategoryNode[]> {
  const [cats, countRows] = await Promise.all([
    db.category.findMany({
      where: { countryId: country.id, status: "ACTIVE", parentId: null },
      orderBy: { sortOrder: "asc" },
      include: { children: { where: { status: "ACTIVE" }, orderBy: { sortOrder: "asc" }, include: { meta: true } }, meta: true },
    }),
    db.$queryRaw<Array<{ slug: string; count: bigint | number }>>(Prisma.sql`
      SELECT category."slug" AS slug, COUNT(product."id")::int AS count
      FROM "Category" category
      LEFT JOIN "Product" product
        ON product."categoryId" = category."id"
       AND product."countryId" = ${country.id}
       AND product."status" = 'ACTIVE'
       AND EXISTS (
         SELECT 1 FROM "Listing" priced_listing
         JOIN "Shop" priced_shop ON priced_shop."id"=priced_listing."shopId"
         JOIN "PriceRecord" priced_record ON priced_record."listingId"=priced_listing.id
         WHERE priced_listing."productId"=product.id AND priced_listing.status='ACTIVE'
           AND priced_shop.status='ACTIVE' AND priced_shop."countryId"=${country.id}
           AND priced_record.source IN (${Prisma.join(PUBLISHED_PRICE_SOURCES.map((source) => Prisma.sql`${source}`))})
       )
      WHERE category."countryId" = ${country.id} AND category."status" = 'ACTIVE'
      GROUP BY category."id", category."slug"
    `),
  ]);
  const countByLeaf = new Map(countRows.map((row) => [row.slug, Number(row.count)]));

  const parseArr = (raw: string | null | undefined): string[] => {
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.slice(0, 4).map(String) : [];
    } catch {
      return [];
    }
  };

  const nodes: CategoryNode[] = [];
  for (const cat of cats) {
    const subs = cat.children.map((child) => ({
      slug: child.slug,
      name: child.name,
      emoji: child.emoji,
      count: countByLeaf.get(child.slug) ?? 0,
      units: parseArr(child.meta?.units),
      brands: parseArr(child.meta?.brands),
    }));
    const count = (countByLeaf.get(cat.slug) ?? 0) + subs.reduce((a, s) => a + s.count, 0);
    nodes.push({
      slug: cat.slug,
      name: cat.name,
      emoji: cat.emoji,
      count,
      units: parseArr(cat.meta?.units),
      brands: parseArr(cat.meta?.brands),
      subs,
    });
  }
  return nodes.filter((n) => n.count > 0 || n.subs.length > 0);
}

// ---------------------------------------------------------------------------
// Mega menu payload — ALL nav items open a mega panel. tree + trending
// (Products), movers + index (Trends), offers + services (Market), provider
// tiles (Providers). One cached call per country layout render.
// ---------------------------------------------------------------------------
export type MegaMenuData = {
  tree: CategoryNode[];
  trending: { slug: string; name: string; emoji: string; imageUrl: string | null; bestPrice: number | null; dayPct: number | null; unit: string }[];
  trends: {
    marketChange7: number | null;
    movers: { slug: string; name: string; emoji: string; dayPct: number | null; bestPrice: number | null; unit: string }[];
    heat: { slug: string; name: string; emoji: string; change7: number | null; count: number }[];
  };
  market: {
    openOffers: number;
    bids: number;
    producers: number;
    services: number;
    latestOffers: { id: string; title: string; unit: string; askingPrice: number; quantity: number; bids: number; producer: string }[];
  };
  providers: {
    shops: number;
    byType: { type: string; label: string; emoji: string; count: number; href: string }[];
    verified: number;
    services: number;
  };
};

export async function getMegaMenuData(country: CountryRow): Promise<MegaMenuData> {
  return cached(`mega:${country.id}`, () => loadMegaMenuData(country), 30_000);
}

async function loadMegaMenuData(country: CountryRow): Promise<MegaMenuData> {
  const [tree, home] = await Promise.all([getCategoryTree(country), getHomeData(country)]);
  const trending = home.trending.slice(0, 5).map((t) => ({
    slug: t.slug,
    name: t.name,
    emoji: t.emoji,
    imageUrl: t.imageUrl,
    bestPrice: t.bestPrice,
    dayPct: t.dayPct,
    unit: t.unit,
  }));

  // trends panel — movers + category heat
  const moverCards = [...(home.drops ?? []), ...(home.trending ?? [])].slice(0, 6);
  const seenSlug = new Set<string>();
  const movers: MegaMenuData["trends"]["movers"] = [];
  for (const m of moverCards) {
    if (seenSlug.has(m.slug) || movers.length >= 5) continue;
    seenSlug.add(m.slug);
    movers.push({
      slug: m.slug, name: m.name, emoji: m.emoji,
      dayPct: m.dayPct, bestPrice: m.bestPrice, unit: m.unit,
    });
  }
  const trends: MegaMenuData["trends"] = {
    marketChange7: home.marketChange7,
    movers,
    heat: (home.categoryHeat ?? [])
      .filter((h) => h.count > 0)
      .slice(0, 6)
      .map((h) => ({ slug: h.slug, name: h.name, emoji: h.emoji, change7: h.change7, count: h.count })),
  };

  // market panel — live offers + services
  const [openOffers, offerRows, servicesCount] = await Promise.all([
    db.producerOffer.count({ where: { countryId: country.id, status: "OPEN" } }),
    db.producerOffer.findMany({
      where: { countryId: country.id, status: "OPEN" },
      orderBy: { createdAt: "desc" },
      take: 4,
      include: { producer: { select: { name: true } }, _count: { select: { bids: true } } },
    }),
    db.providerService.count({ where: { status: "ACTIVE" } }),
  ]);
  const bids = await db.producerBid.count({
    where: { offer: { countryId: country.id, status: "OPEN" } },
  });
  const producers = await db.user.count({
    where: { roles: { contains: "PRODUCER" }, active: true },
  });
  const market: MegaMenuData["market"] = {
    openOffers,
    bids,
    producers,
    services: servicesCount,
    latestOffers: offerRows.map((o) => ({
      id: o.id,
      title: o.title,
      unit: o.unit,
      askingPrice: o.askingPrice,
      quantity: o.quantity,
      bids: o._count.bids,
      producer: o.producer.name,
    })),
  };

  // providers panel — typed directory tiles
  const [shopsCount, providerGroups, verifiedCount] = await Promise.all([
    db.shop.count({ where: { countryId: country.id, status: "ACTIVE" } }),
    db.provider.groupBy({
      by: ["type"],
      where: { countryId: country.id, status: "ACTIVE" },
      _count: { _all: true },
    }),
    db.provider.count({ where: { countryId: country.id, status: "ACTIVE", verifiedAt: { not: null } } }),
  ]);
  const TYPE_META: Record<string, { label: string; emoji: string; href: string }> = {
    MANUFACTURER: { label: "Manufacturers", emoji: "🏭", href: "/manufacturers" },
    DISTRIBUTOR: { label: "Distributors", emoji: "🏬", href: "/distributors" },
    WHOLESALE: { label: "Wholesale & farms", emoji: "📦", href: "/wholesale" },
    COLD_STORAGE: { label: "Cold storage", emoji: "❄️", href: "/cold-storage" },
    TRANSPORT: { label: "Transport", emoji: "🚚", href: "/transport" },
    FARM: { label: "Farms", emoji: "🌾", href: "/wholesale" },
  };
  const providers: MegaMenuData["providers"] = {
    shops: shopsCount,
    byType: providerGroups
      .map((g) => ({
        type: g.type,
        ...(TYPE_META[g.type] ?? { label: g.type, emoji: "🔧", href: "" }),
        count: g._count._all,
      }))
      .filter((g) => g.href)
      .sort((a, b) => b.count - a.count),
    verified: verifiedCount,
    services: servicesCount,
  };

  return { tree, trending, trends, market, providers };
}

// ---------------------------------------------------------------------------
// Community reporter trust — how reliable is a member's price reporting?
//   reports · agreement with consensus · flags against their reports
//   level: NEW < 3 reports · ACTIVE < 10 · TRUSTED ≥10 & ≥60% agree · TOP ≥25 & ≥80%
// ---------------------------------------------------------------------------
export type ReporterTrust = {
  level: "NEW" | "ACTIVE" | "TRUSTED" | "TOP";
  score: number; // 0-100
  reports: number;
  agreeRate: number | null;
  flagged: number;
};

export async function getReporterTrust(country: CountryRow): Promise<Map<string, { level: ReporterTrust["level"]; score: number }>> {
  const all = await getReporterTrustFull(country);
  const out = new Map<string, { level: ReporterTrust["level"]; score: number }>();
  for (const [k, v] of all) out.set(k, { level: v.level, score: v.score });
  return out;
}

export async function getReporterTrustFull(country: CountryRow): Promise<Map<string, ReporterTrust>> {
  return cached(`trust:${country.id}`, async () => {
    // all-time reports for this country's products
    const reports = await db.userReport.findMany({
      where: { product: { countryId: country.id } },
      select: { id: true, userId: true, productId: true, price: true },
    });
    // all-time consensus (mode price) per product
    const modeByProduct = new Map<string, number>();
    {
      const counts = new Map<string, Map<number, number>>();
      for (const r of reports) {
        const m = counts.get(r.productId) ?? new Map<number, number>();
        const k = Math.round(r.price);
        m.set(k, (m.get(k) ?? 0) + 1);
        counts.set(r.productId, m);
      }
      for (const [pid, m] of counts) {
        let mode = 0, best = -1;
        for (const [price, c] of m) if (c > best) { mode = price; best = c; }
        modeByProduct.set(pid, mode);
      }
    }
    // flags against reports (spam/wrong-price reports target PRICE_REPORT rows)
    const flags = await db.contentReport.findMany({
      where: { targetType: "PRICE_REPORT", status: "OPEN" },
      select: { targetId: true },
    });
    const flaggedReportIds = new Set(flags.map((f) => f.targetId));

    const agg = new Map<string, ReporterTrust & { agree: number }>();
    for (const r of reports) {
      const mode = modeByProduct.get(r.productId);
      const agree = mode != null && Math.abs(r.price - mode) <= Math.max(2, mode * 0.03);
      const cur = agg.get(r.userId) ?? { level: "NEW" as const, score: 0, reports: 0, agreeRate: null, flagged: 0, agree: 0 };
      cur.reports += 1;
      if (agree) cur.agree += 1;
      if (flaggedReportIds.has(r.id)) cur.flagged += 1;
      agg.set(r.userId, cur);
    }

    const out = new Map<string, ReporterTrust>();
    for (const [userId, a] of agg) {
      const agreeRate = a.reports ? a.agree / a.reports : null;
      let level: ReporterTrust["level"] = "NEW";
      if (a.reports >= 25 && (agreeRate ?? 0) >= 0.8) level = "TOP";
      else if (a.reports >= 10 && (agreeRate ?? 0) >= 0.6) level = "TRUSTED";
      else if (a.reports >= 3) level = "ACTIVE";
      const score = Math.round(
        Math.min(100, a.reports * 2 + (agreeRate ?? 0) * 60 - a.flagged * 10)
      );
      out.set(userId, { level, score: Math.max(0, score), reports: a.reports, agreeRate, flagged: a.flagged });
    }
    return out;
  }, 120_000);
}

// ---------------------------------------------------------------------------
// Admin overview (global)
// ---------------------------------------------------------------------------
export type AdminOverview = {
  counts: {
    countries: number;
    shops: number;
    shopsPending: number;
    products: number;
    productsCommunity: number;
    productsPending: number;
    records: number;
    reports: number;
    submissionsPending: number;
    users: number;
  };
  syncHealth: {
    shopId: string;
    shopName: string;
    countryFlag: string;
    status: string;
    syncEnabled: boolean;
    lastSyncAt: string | null;
    lastSyncStatus: string | null;
    successRate7d: number | null;
    runs7d: number;
    mode: string;
  }[];
  recentRuns: {
    id: string;
    shopName: string;
    countryFlag: string;
    status: string;
    trigger: string;
    startedAt: string;
    itemsUpdated: number;
    durationMs: number;
  }[];
  recentSubmissions: {
    id: string;
    siteName: string;
    siteUrl: string;
    countryFlag: string;
    submitterName: string;
    createdAt: string;
    status: string;
  }[];
};

export async function getAdminOverview(): Promise<AdminOverview> {
  const [countries, shops, products, records, reports, pendingCount, users, runs] = await Promise.all([
    db.country.count(),
    db.shop.count(),
    db.product.count(),
    db.priceRecord.count(),
    db.userReport.count(),
    db.sourceSubmission.count({ where: { status: "PENDING" } }),
    db.user.count(),
    db.syncRun.findMany({
      orderBy: { startedAt: "desc" },
      take: 8,
      include: { shop: { include: { country: true } } },
    }),
  ]);

  const allShops = await db.shop.findMany({
    where: { status: { in: ["ACTIVE", "PENDING"] } },
    include: { country: true },
    orderBy: { name: "asc" },
  });
  const since = addDays(new Date(), -7);
  const runStats = await db.syncRun.findMany({
    where: { startedAt: { gte: since } },
    select: { shopId: true, status: true },
  });

  const syncHealth = allShops.map((s) => {
    const rows = runStats.filter((r) => r.shopId === s.id);
    const ok = rows.filter((r) => r.status === "SUCCESS" || r.status === "PARTIAL").length;
    return {
      shopId: s.id,
      shopName: s.name,
      countryFlag: s.country.flag,
      status: s.status,
      syncEnabled: s.syncEnabled,
      lastSyncAt: s.lastSyncAt ? s.lastSyncAt.toISOString() : null,
      lastSyncStatus: s.lastSyncStatus,
      successRate7d: rows.length ? Math.round((ok / rows.length) * 100) : null,
      runs7d: rows.length,
      mode: s.adapterMode,
    };
  });

  const submissions = await db.sourceSubmission.findMany({
    orderBy: { createdAt: "desc" },
    take: 6,
    include: { country: true },
  });

  const [shopsPending, productsCommunity, productsPending] = await Promise.all([
    db.shop.count({ where: { status: "PENDING" } }),
    db.product.count({ where: { origin: "COMMUNITY" } }),
    db.product.count({ where: { status: "PENDING" } }),
  ]);

  return {
    counts: {
      countries,
      shops,
      shopsPending,
      products,
      productsCommunity,
      productsPending,
      records,
      reports,
      submissionsPending: pendingCount,
      users,
    },
    syncHealth,
    recentRuns: runs.map((r) => ({
      id: r.id,
      shopName: r.shop.name,
      countryFlag: r.shop.country.flag,
      status: r.status,
      trigger: r.trigger,
      startedAt: r.startedAt.toISOString(),
      itemsUpdated: r.itemsUpdated,
      durationMs: r.durationMs,
    })),
    recentSubmissions: submissions.map((s) => ({
      id: s.id,
      siteName: s.siteName,
      siteUrl: s.siteUrl,
      countryFlag: s.country.flag,
      submitterName: s.submitterName,
      createdAt: s.createdAt.toISOString(),
      status: s.status,
    })),
  };
}

// ---------------------------------------------------------------------------
// Cart (country-level watch basket) — per-product best prices + per-shop totals
// DELIVERY-AWARE: every shop carries its own delivery charge model
// (FREE / FIXED flat / PER_KG / PERCENT of subtotal, with min-order and
// free-over thresholds). The smart plan compares:
//   · split across shops (each shop charges its own delivery on its slice)
//   · one shop for everything (a single delivery charge)
// and recommends whichever is genuinely cheaper after delivery.
// ---------------------------------------------------------------------------
export type DeliveryInfo = {
  mode: string; // FREE | FIXED | PER_KG | PERCENT
  amount: number;
  minOrder: number | null;
  freeOver: number | null;
  note: string | null;
};

export type CartSummary = {
  items: {
    slug: string;
    name: string;
    emoji: string;
    imageUrl: string | null;
    unit: string;
    weightKg: number; // estimated weight for PER_KG delivery pricing
    bestPrice: number | null;
    bestShop: { id: string; name: string; color: string } | null;
    unitPriceLabel: string | null;
    dayPct: number | null;
    providerCount: number;
    consensus: Consensus;
    providers: { shopId: string; shopName: string; shopColor: string; price: number; inStock: boolean }[];
  }[];
  shopTotals: {
    shopId: string; shopName: string; shopColor: string; total: number | null; complete: number; items: number;
    delivery: DeliveryInfo | null;
    deliveryCharge: number | null; // computed for the full basket
    grandTotal: number | null; // subtotal + delivery (complete baskets only)
  }[];
  bestTotal: number | null;
  // smart shopping list — buy each item at ITS cheapest provider
  smart: {
    total: number | null; // sum of per-item best prices (may span shops)
    cheapestSingleShop: number | null; // cheapest basket from ONE shop
    savings: number | null; // single-shop − smart (what splitting saves)
    missing: number; // items without any in-stock provider
  };
  // delivery-aware smart plan
  plan: {
    // split plan: per-item cheapest provider grouped per shop, each shop's
    // delivery charge applied to its slice
    split: {
      shops: { shopId: string; shopName: string; shopColor: string; subtotal: number; deliveryCharge: number; freeOver?: number | null; note?: string | null }[];
      itemsTotal: number | null;
      deliveryTotal: number | null;
      grandTotal: number | null;
      shopCount: number;
    };
    single: {
      shopId: string | null;
      shopName: string | null;
      shopColor: string | null;
      subtotal: number | null;
      deliveryCharge: number | null;
      grandTotal: number | null;
    };
    advice: "split" | "single" | "same" | "none";
    adviceNote: string; // human explanation for the recommendation
    savings: number | null; // |split − single| whichever is recommended
  };
};

// Estimate the physical weight (kg) of a cart line for PER_KG delivery.
// Products sold by weight (kg/g units) carry their actual weight; piece/pack
// items count as 0.5kg each as a reasonable basket-weight approximation.
function estimateWeightKg(unit: string, qty = 1): number {
  const u = unit.toLowerCase();
  const kg = /([\d.]+)\s*kg/.exec(u);
  if (kg) return parseFloat(kg[1]) * qty;
  const g = /([\d.]+)\s*(g|gram|gm)\b/.exec(u);
  if (g) return (parseFloat(g[1]) / 1000) * qty;
  const lb = /([\d.]+)\s*(lb|pound)/.exec(u);
  if (lb) return parseFloat(lb[1]) * 0.45 * qty;
  return 0.5 * qty; // per-piece / per-pack / per-dozen approximation
}

// Delivery charge for a shop given its model and the slice being ordered.
function deliveryChargeFor(shop: DeliveryInfo, subtotal: number, weightKg: number): number {
  if (!shop || shop.mode === "FREE") return 0;
  if (shop.freeOver != null && subtotal >= shop.freeOver) return 0; // threshold beats the model
  switch (shop.mode) {
    case "FIXED":
      return shop.amount;
    case "PER_KG":
      return Math.max(shop.amount * weightKg, subtotal > 0 ? 15 : 0); // small floor keeps per-kg honest
    case "PERCENT":
      return Math.max((subtotal * shop.amount) / 100, 10);
    default:
      return 0;
  }
}

// map a shop brief onto the delivery-only shape
function toDelivery(shop: ShopBrief | null | undefined): DeliveryInfo | null {
  if (!shop) return null;
  return {
    mode: shop.deliveryMode,
    amount: shop.deliveryAmount,
    minOrder: shop.deliveryMinOrder,
    freeOver: shop.deliveryFreeOver,
    note: shop.deliveryNote,
  };
}

export async function getCartSummary(country: CountryRow, slugs: string[]): Promise<CartSummary> {
  const data = await loadCountryData(country.id);
  const axis = data.axis;
  const items: CartSummary["items"] = [];
  const shopAgg = new Map<string, { shopId: string; shopName: string; shopColor: string; total: number; complete: number; items: number; weight: number }>();

  for (const slug of slugs) {
    const product = data.products.find((p) => p.slug === slug && p.status === "ACTIVE");
    if (!product) continue;
    const card = toCard(product, data, axis, 30, country.currencySymbol);
    const providers = product.listings
      .map((l) => {
        const latest = latestOf(l);
        if (!latest || !isPublishedPriceFresh(latest.day)) return null;
        return { shopId: l.shop.id, shopName: l.shop.name, shopColor: l.shop.color, price: latest.price, inStock: latest.inStock, delivery: toDelivery(l.shop) };
      })
      .filter((x): x is NonNullable<typeof x> => x != null);
    items.push({
      slug: product.slug,
      name: product.name,
      emoji: product.emoji,
      imageUrl: product.imageUrl,
      unit: product.unit,
      weightKg: estimateWeightKg(product.unit),
      bestPrice: card.bestPrice,
      bestShop: card.bestShop ? { id: card.bestShop.id, name: card.bestShop.name, color: card.bestShop.color } : null,
      unitPriceLabel: card.unitPriceLabel,
      dayPct: card.dayPct,
      providerCount: providers.length,
      consensus: card.consensus,
      providers: providers.map(({ delivery, ...rest }) => rest),
    });
    const weight = estimateWeightKg(product.unit);
    for (const pr of providers) {
      if (!pr.inStock) continue;
      const cur = shopAgg.get(pr.shopId) ?? {
        shopId: pr.shopId, shopName: pr.shopName, shopColor: pr.shopColor, total: 0, complete: 0, items: 0, weight: 0,
      };
      cur.total += pr.price;
      cur.complete += 1;
      cur.items += 1;
      cur.weight += weight;
      shopAgg.set(pr.shopId, cur);
    }
    // count stock-gaps for shops that carry the product but OOS
    for (const pr of providers) {
      if (pr.inStock) continue;
      const cur = shopAgg.get(pr.shopId) ?? {
        shopId: pr.shopId, shopName: pr.shopName, shopColor: pr.shopColor, total: 0, complete: 0, items: 0, weight: 0,
      };
      cur.items += 1;
      shopAgg.set(pr.shopId, cur);
    }
  }

  // delivery info per shop id
  const deliveryByShop = new Map<string, DeliveryInfo>();
  for (const shop of data.shops) {
    const delivery = toDelivery(shop);
    if (delivery) deliveryByShop.set(shop.id, delivery);
  }

  const shopTotals: CartSummary["shopTotals"] = [...shopAgg.values()]
    .map((s) => {
      const complete = s.complete === items.length && items.length > 0;
      const delivery = deliveryByShop.get(s.shopId) ?? null;
      const subtotal = complete ? s.total : null;
      const deliveryCharge = complete && delivery
        ? (delivery.minOrder != null && s.total < delivery.minOrder ? null : deliveryChargeFor(delivery, s.total, s.weight))
        : null;
      return {
        shopId: s.shopId, shopName: s.shopName, shopColor: s.shopColor,
        total: subtotal, complete: s.complete, items: s.items,
        delivery,
        deliveryCharge,
        grandTotal: subtotal != null && deliveryCharge != null ? Math.round((subtotal + deliveryCharge) * 100) / 100 : null,
      };
    })
    .sort((a, b) => (a.grandTotal ?? a.total ?? 1e12) - (b.grandTotal ?? b.total ?? 1e12) || b.complete - a.complete);

  // smart shopping list — per-item bests (in-stock only), savings vs
  // buying the whole basket at the cheapest single shop
  const inStockBests = items.map((i) => {
    const pool = i.providers.filter((p) => p.inStock);
    const use = pool;
    return use.length ? Math.min(...use.map((p) => p.price)) : null;
  });
  const smartTotal = inStockBests.every((v) => v != null) ? inStockBests.reduce((a, b) => a! + b!, 0) : null;
  const cheapestSingleShop = shopTotals.find((s) => s.total != null)?.total ?? null;
  const missing = inStockBests.filter((v) => v == null).length;
  const savings =
    smartTotal != null && cheapestSingleShop != null && cheapestSingleShop > smartTotal
      ? Math.round((cheapestSingleShop - smartTotal) * 100) / 100
      : null;

  // ---- delivery-aware smart plan ------------------------------------------
  // split: per-item cheapest in-stock provider grouped by shop
  const splitShops = new Map<string, { shopId: string; shopName: string; shopColor: string; subtotal: number; weight: number }>();
  let splitItemsTotal = 0;
  let splitOk = true;
  for (const it of items) {
    const pool = it.providers.filter((p) => p.inStock);
    const use = pool;
    if (!use.length) { splitOk = false; continue; }
    // Prefer the cheapest available offer; also prefer shops already in the split (fewer
    // stops) when the price difference is zero — deterministic tie-break
    let best = use[0];
    for (const pr of use) {
      if (pr.price < best.price || (pr.price === best.price && splitShops.has(pr.shopId) && !splitShops.has(best.shopId))) best = pr;
    }
    splitItemsTotal += best.price;
    const cur = splitShops.get(best.shopId) ?? {
      shopId: best.shopId, shopName: best.shopName, shopColor: best.shopColor, subtotal: 0, weight: 0,
    };
    cur.subtotal += best.price;
    cur.weight += it.weightKg;
    splitShops.set(best.shopId, cur);
  }
  const splitRows = [...splitShops.values()].map((s) => {
    const delivery = deliveryByShop.get(s.shopId) ?? null;
    const charge = delivery ? deliveryChargeFor(delivery, s.subtotal, s.weight) : 0;
    return {
      shopId: s.shopId, shopName: s.shopName, shopColor: s.shopColor,
      subtotal: Math.round(s.subtotal * 100) / 100,
      deliveryCharge: Math.round(charge * 100) / 100,
      freeOver: delivery?.freeOver ?? null,
      note: delivery?.note ?? null,
    };
  });
  const splitDeliveryTotal = splitRows.reduce((a, b) => a + b.deliveryCharge, 0);
  const splitGrand = splitOk && items.length
    ? Math.round((splitItemsTotal + splitDeliveryTotal) * 100) / 100
    : null;

  // single: cheapest complete basket incl. its delivery
  const singleBest = shopTotals.find((s) => s.grandTotal != null) ?? shopTotals.find((s) => s.total != null) ?? null;
  const single = {
    shopId: singleBest?.shopId ?? null,
    shopName: singleBest?.shopName ?? null,
    shopColor: singleBest?.shopColor ?? null,
    subtotal: singleBest?.total ?? null,
    deliveryCharge: singleBest?.deliveryCharge ?? null,
    grandTotal: singleBest?.grandTotal ?? null,
  };

  // advice — compare the two real plans
  let advice: CartSummary["plan"]["advice"] = "none";
  let adviceNote = "No provider can fill this basket yet — try adding different items.";
  let planSavings: number | null = null;
  if (splitGrand != null && single.grandTotal != null) {
    const diff = Math.round((single.grandTotal - splitGrand) * 100) / 100;
    if (Math.abs(diff) < 0.51 || splitRows.length <= 1) {
      advice = "same";
      adviceNote =
        splitRows.length > 1
          ? "Splitting and the best single shop cost about the same after delivery — go with whichever stop is closer."
          : `${single.shopName ?? "One shop"} already matches the best split price — buy everything there and save a trip.`;
    } else if (diff > 0) {
      advice = "split";
      planSavings = diff;
      adviceNote = `Split across ${splitRows.length} shops and save ${diff.toFixed(0)} ${country.currency} even after paying ${splitRows.length} delivery charges.`;
    } else {
      advice = "single";
      planSavings = -diff;
      adviceNote = `Delivery charges eat the item savings — buy the whole basket at ${single.shopName ?? "one shop"} instead (${(-diff).toFixed(0)} ${country.currency} cheaper).`;
    }
  } else if (splitGrand != null) {
    advice = "split";
    adviceNote = "No single shop carries everything — the split plan is the way to go.";
  }

  return {
    items,
    shopTotals,
    bestTotal: cheapestSingleShop,
    smart: { total: smartTotal, cheapestSingleShop, savings, missing },
    plan: {
      split: {
        shops: splitRows,
        itemsTotal: splitOk && items.length ? Math.round(splitItemsTotal * 100) / 100 : null,
        deliveryTotal: Math.round(splitDeliveryTotal * 100) / 100,
        grandTotal: splitGrand,
        shopCount: splitRows.length,
      },
      single,
      advice,
      adviceNote,
      savings: planSavings,
    },
  };
}

// ---------------------------------------------------------------------------
// User favorites (watch list)
// ---------------------------------------------------------------------------
export async function getUserFavorites(userId: string) {
  const rows = await db.favorite.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: {
      product: {
        include: {
          country: { select: { slug: true, name: true, flag: true, currencySymbol: true } },
          category: { select: { name: true, emoji: true } },
        },
      },
    },
    take: 60,
  });
  return rows;
}

// ---------------------------------------------------------------------------
// My activity (/me)
// ---------------------------------------------------------------------------
export async function getUserActivity(userId: string) {
  const [reports, listed, submissions] = await Promise.all([
    db.userReport.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { product: { include: { country: { select: { slug: true, currencySymbol: true, flag: true } } } }, shop: true },
    }),
    db.product.findMany({
      where: { submittedById: userId },
      orderBy: { createdAt: "desc" },
      include: { country: { select: { slug: true, flag: true, currencySymbol: true } }, category: true },
    }),
    db.sourceSubmission.findMany({
      where: { submittedById: userId },
      orderBy: { createdAt: "desc" },
      include: { country: { select: { flag: true, slug: true } } },
    }),
  ]);
  return { reports, listed, submissions };
}
