import { Prisma } from "@prisma/client";
import { db } from "./db";
import { addDays } from "./format";
import { PUBLISHED_PRICE_SOURCES } from "./price-provenance";

type ProductRow = {
  id: string;
  slug: string;
  name: string;
  emoji: string;
  unit: string;
  category_slug: string;
  category_name: string;
  category_emoji: string;
  has_listings: boolean;
  generic_id: string | null;
  generic_slug: string | null;
  generic_name: string | null;
};

type SeriesRow = {
  kind: "product" | "shop";
  product_id: string | null;
  shop_id: string | null;
  shop_name: string | null;
  shop_slug: string | null;
  shop_color: string | null;
  day: string;
  value: number;
  listings: number | null;
};

type Point = { d: string; v: number };

export type TrendMoverRef = {
  groupKey: string;
  genericSlug: string | null;
  name: string;
  emoji: string;
  dayPct: number;
  representativeProductId: string;
  representativeProductSlug: string;
  representativeProductName: string;
  unit: string;
};

export type GenericVolatility = {
  groupKey: string;
  genericSlug: string | null;
  name: string;
  slug: string;
  productName: string;
  emoji: string;
  vol: number;
  unit: string;
};

export type TargetedTrendRead = {
  marketIndex: Point[];
  categoryIndexes: { slug: string; name: string; emoji: string; series: Point[]; change7: number | null; count: number }[];
  moverUpIds: string[];
  moverDownIds: string[];
  moverGroupsUp: TrendMoverRef[];
  moverGroupsDown: TrendMoverRef[];
  volatile: GenericVolatility[];
  shopIndexes: { name: string; slug: string; color: string; series: Point[]; change7: number | null; listings: number }[];
  stats: { products: number; trendGroups: number; genericGroups: number; groupedProducts: number; dropping: number; rising: number; avgDayPct: number | null };
};

function pctChangeLast(series: Point[], span: number): number | null {
  if (series.length < 2) return null;
  const last = series[series.length - 1].v;
  const target = series.length >= span + 1 ? series[series.length - 1 - span].v : series[0].v;
  return target ? ((last - target) / target) * 100 : null;
}

function indexSeries(input: Point[][]): Point[] {
  const byDay = new Map<string, number[]>();
  for (const series of input) {
    for (const point of series) {
      const values = byDay.get(point.d) ?? [];
      values.push(point.v);
      byDay.set(point.d, values);
    }
  }
  const days = [...byDay.keys()].sort();
  if (!days.length) return [];
  const first = byDay.get(days[0])!;
  const base = first.reduce((sum, value) => sum + value, 0) / first.length;
  if (!base) return [];
  return days.map((day) => ({
    d: day,
    v: +(byDay.get(day)!.reduce((sum, value) => sum + value, 0) / byDay.get(day)!.length / base * 100).toFixed(2),
  }));
}

/**
 * Convert every exact product to its own first-observation index before taking
 * the daily mean. This prevents a 5 kg branded pack from outweighing a 1 kg
 * pack merely because its absolute price is higher, and prevents a generic
 * group with many brands from dominating broader category/market indexes.
 */
function aggregateNormalizedSeries(input: Point[][]): Point[] {
  const byDay = new Map<string, number[]>();
  for (const series of input) {
    const base = series.find((point) => point.v > 0)?.v;
    if (!base) continue;
    for (const point of series) {
      if (point.v <= 0) continue;
      const values = byDay.get(point.d) ?? [];
      values.push((point.v / base) * 100);
      byDay.set(point.d, values);
    }
  }
  return [...byDay.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([day, values]) => ({
    d: day,
    v: +(values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2),
  }));
}

function pickRepresentativeProduct(
  products: ProductRow[],
  productSeries: Map<string, Point[]>,
  groupDayPct: number,
): ProductRow {
  const sign = Math.sign(groupDayPct);
  return products.map((product) => {
    const series = productSeries.get(product.id) ?? [];
    const dayPct = pctChangeLast(series, 1);
    return {
      product,
      series,
      sameDirection: dayPct != null && Math.sign(dayPct) === sign ? 1 : 0,
      latestDay: series.at(-1)?.d ?? "",
    };
  }).sort((left, right) => (
    right.sameDirection - left.sameDirection
    || right.latestDay.localeCompare(left.latestDay)
    || right.series.length - left.series.length
    || left.product.id.localeCompare(right.product.id)
  ))[0].product;
}

/**
 * Purpose-specific trend projection. PostgreSQL collapses provider snapshots
 * to exact-product-day series before returning them to Node. The read model
 * then rolls exact products into their country-neutral GenericProduct root for
 * trends while retaining a representative exact product for drill-down.
 */
export async function loadTargetedTrendRead(countryId: string): Promise<TargetedTrendRead> {
  const now = new Date();
  const historySince = addDays(now, -45);
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const axisStart = addDays(today, -29);
  const sources = Prisma.join(PUBLISHED_PRICE_SOURCES.map((source) => Prisma.sql`${source}`));
  const eligible = Prisma.sql`
    SELECT product."id"
    FROM "Product" product
    WHERE product."countryId" = ${countryId} AND product."status" = 'ACTIVE'
      AND EXISTS (
        SELECT 1 FROM "Listing" priced_listing
        JOIN "Shop" priced_shop ON priced_shop."id" = priced_listing."shopId"
        JOIN "PriceRecord" priced_record ON priced_record."listingId" = priced_listing."id"
        WHERE priced_listing."productId" = product."id"
          AND priced_listing."status" = 'ACTIVE' AND priced_shop."status" = 'ACTIVE'
          AND priced_shop."countryId" = ${countryId}
          AND priced_record."source" IN (${sources})
      )
  `;
  const genericHierarchy = Prisma.sql`
    generic_lineage AS (
      SELECT generic_product."id" AS member_id, generic_product."id" AS ancestor_id,
        generic_product."parentId" AS parent_id, generic_product."slug", generic_product."name",
        0 AS depth, ARRAY[generic_product."id"]::text[] AS path
      FROM "GenericProduct" generic_product
      WHERE generic_product."active"
      UNION ALL
      SELECT lineage.member_id, parent."id", parent."parentId", parent."slug", parent."name",
        lineage.depth + 1, lineage.path || parent."id"
      FROM generic_lineage lineage
      JOIN "GenericProduct" parent ON parent."id" = lineage.parent_id
      WHERE parent."active" AND lineage.depth < 15 AND NOT parent."id" = ANY(lineage.path)
    ),
    generic_roots AS (
      SELECT DISTINCT ON (member_id) member_id, ancestor_id AS id, slug, name
      FROM generic_lineage
      WHERE slug NOT LIKE 'category-%'
      ORDER BY member_id, depth DESC
    )
  `;

  const [products, rows] = await Promise.all([
    db.$queryRaw<ProductRow[]>(Prisma.sql`
      WITH RECURSIVE eligible AS MATERIALIZED (${eligible}), ${genericHierarchy}
      SELECT product."id", product."slug", product."name", product."emoji", product."unit",
        COALESCE(parent_category."slug", leaf_category."slug") AS category_slug,
        COALESCE(parent_category."name", leaf_category."name") AS category_name,
        COALESCE(parent_category."emoji", leaf_category."emoji") AS category_emoji,
        generic_root."id" AS generic_id,
        generic_root."slug" AS generic_slug,
        generic_root."name" AS generic_name,
        EXISTS (
          SELECT 1 FROM "Listing" listing
          JOIN "Shop" shop ON shop."id" = listing."shopId"
          WHERE listing."productId" = product."id" AND listing."status" = 'ACTIVE'
            AND shop."status" = 'ACTIVE' AND shop."countryId" = ${countryId}
        ) AS has_listings
      FROM eligible
      JOIN "Product" product ON product."id" = eligible."id"
      JOIN "Category" leaf_category ON leaf_category."id" = product."categoryId"
      LEFT JOIN "Category" parent_category ON parent_category."id" = leaf_category."parentId"
      LEFT JOIN "ProductIdentity" product_identity ON product_identity."id" = product."canonicalProductId"
      LEFT JOIN "GenericProduct" generic_product
        ON generic_product."id" = product_identity."genericProductId" AND generic_product."active"
      LEFT JOIN generic_roots generic_root ON generic_root.member_id = generic_product."id"
      ORDER BY product."id"
    `),
    db.$queryRaw<SeriesRow[]>(Prisma.sql`
      WITH RECURSIVE eligible AS MATERIALIZED (${eligible}), ${genericHierarchy},
      daily_listing AS MATERIALIZED (
        SELECT DISTINCT ON (listing."id", (price."recordedAt" AT TIME ZONE 'UTC')::date)
          listing."id" AS listing_id, listing."productId" AS product_id,
          CASE
            WHEN generic_product."id" IS NOT NULL
              THEN 'generic:' || generic_root."id"
            ELSE 'product:' || listing."productId"
          END AS group_key,
          shop."id" AS shop_id, shop."name" AS shop_name, shop."slug" AS shop_slug, shop."color" AS shop_color,
          (price."recordedAt" AT TIME ZONE 'UTC')::date AS price_day,
          price."price" AS price, price."inStock" AS in_stock, price."recordedAt" AS recorded_at
        FROM "Listing" listing
        JOIN eligible ON eligible."id" = listing."productId"
        JOIN "Shop" shop ON shop."id" = listing."shopId"
        JOIN "Product" product ON product."id" = listing."productId"
        LEFT JOIN "ProductIdentity" product_identity ON product_identity."id" = product."canonicalProductId"
        LEFT JOIN "GenericProduct" generic_product
          ON generic_product."id" = product_identity."genericProductId" AND generic_product."active"
        LEFT JOIN generic_roots generic_root ON generic_root.member_id = generic_product."id"
        JOIN "PriceRecord" price ON price."listingId" = listing."id"
        WHERE listing."status" = 'ACTIVE' AND shop."status" = 'ACTIVE' AND shop."countryId" = ${countryId}
          AND price."recordedAt" >= ${historySince} AND price."source" IN (${sources})
        ORDER BY listing."id", (price."recordedAt" AT TIME ZONE 'UTC')::date, price."recordedAt" DESC
      ),
      product_daily AS (
        SELECT product_id, price_day, MIN(price) AS value
        FROM daily_listing
        WHERE in_stock AND price_day >= ${axisStart}::date
        GROUP BY product_id, price_day
      ),
      daily_with_base AS (
        SELECT daily_listing.*,
          FIRST_VALUE(price) OVER (PARTITION BY listing_id ORDER BY price_day) AS base_price
        FROM daily_listing
      ),
      shop_counts AS (
        SELECT shop_id, COUNT(DISTINCT listing_id)::int AS listings
        FROM daily_with_base WHERE base_price <> 0 GROUP BY shop_id
      ),
      shop_group_daily AS (
        SELECT shop_id, shop_name, shop_slug, shop_color, group_key, price_day,
          AVG(ROUND((price / base_price)::numeric, 4)::double precision) * 100 AS value
        FROM daily_with_base
        WHERE base_price <> 0
        GROUP BY shop_id, shop_name, shop_slug, shop_color, group_key, price_day
      ),
      shop_daily AS (
        SELECT shop_id, shop_name, shop_slug, shop_color, price_day, AVG(value) AS value
        FROM shop_group_daily
        GROUP BY shop_id, shop_name, shop_slug, shop_color, price_day
      )
      SELECT 'product'::text AS kind, product_id, NULL::text AS shop_id, NULL::text AS shop_name,
        NULL::text AS shop_slug, NULL::text AS shop_color, TO_CHAR(price_day, 'YYYY-MM-DD') AS day,
        value::double precision AS value, NULL::int AS listings
      FROM product_daily
      UNION ALL
      SELECT 'shop', NULL, shop_daily.shop_id, shop_daily.shop_name, shop_daily.shop_slug, shop_daily.shop_color,
        TO_CHAR(shop_daily.price_day, 'YYYY-MM-DD'), shop_daily.value, shop_counts.listings
      FROM shop_daily JOIN shop_counts ON shop_counts.shop_id = shop_daily.shop_id
    `),
  ]);

  const productSeries = new Map<string, Point[]>();
  const shops = new Map<string, { name: string; slug: string; color: string; listings: number; series: Point[] }>();
  for (const row of rows) {
    if (row.kind === "product" && row.product_id) {
      const series = productSeries.get(row.product_id) ?? [];
      series.push({ d: row.day, v: Number(row.value) });
      productSeries.set(row.product_id, series);
    } else if (row.kind === "shop" && row.shop_id && row.shop_name && row.shop_slug && row.shop_color) {
      const shop = shops.get(row.shop_id) ?? {
        name: row.shop_name, slug: row.shop_slug, color: row.shop_color,
        listings: Number(row.listings ?? 0), series: [],
      };
      shop.series.push({ d: row.day, v: +Number(row.value).toFixed(2) });
      shops.set(row.shop_id, shop);
    }
  }
  for (const series of productSeries.values()) series.sort((a, b) => a.d.localeCompare(b.d));
  for (const shop of shops.values()) shop.series.sort((a, b) => a.d.localeCompare(b.d));

  const groups = new Map<string, {
    groupKey: string;
    genericSlug: string | null;
    name: string;
    emoji: string;
    categorySlug: string;
    categoryName: string;
    categoryEmoji: string;
    products: ProductRow[];
    series: Point[];
  }>();
  for (const product of products) {
    const groupKey = product.generic_id ? `generic:${product.generic_id}` : `product:${product.id}`;
    const group = groups.get(groupKey) ?? {
      groupKey,
      genericSlug: product.generic_slug,
      name: product.generic_name ?? product.name,
      emoji: product.generic_id ? product.category_emoji : product.emoji,
      categorySlug: product.category_slug,
      categoryName: product.category_name,
      categoryEmoji: product.category_emoji,
      products: [],
      series: [],
    };
    group.products.push(product);
    groups.set(groupKey, group);
  }
  for (const group of groups.values()) {
    group.series = aggregateNormalizedSeries(group.products.map((product) => productSeries.get(product.id) ?? []));
  }

  const marketIndex = indexSeries([...groups.values()].map((group) => group.series));
  const categoryMeta = new Map<string, { name: string; emoji: string }>();
  const categorySeries = new Map<string, Point[][]>();
  for (const group of groups.values()) {
    categoryMeta.set(group.categorySlug, { name: group.categoryName, emoji: group.categoryEmoji });
    const series = categorySeries.get(group.categorySlug) ?? [];
    series.push(group.series);
    categorySeries.set(group.categorySlug, series);
  }
  const categoryIndexes = [...categoryMeta].map(([slug, meta]) => {
    const series = indexSeries(categorySeries.get(slug) ?? []);
    return { slug, ...meta, series, change7: pctChangeLast(series, 7), count: (categorySeries.get(slug) ?? []).length };
  }).filter((category) => category.series.length > 1)
    .sort((a, b) => (b.change7 ?? 0) - (a.change7 ?? 0));

  const changes = [...groups.values()].map((group) => ({ group, dayPct: pctChangeLast(group.series, 1) }));
  const toMover = ({ group, dayPct }: (typeof changes)[number]): TrendMoverRef => {
    const representative = pickRepresentativeProduct(group.products, productSeries, dayPct!);
    return {
      groupKey: group.groupKey,
      genericSlug: group.genericSlug,
      name: group.name,
      emoji: group.emoji,
      dayPct: dayPct!,
      representativeProductId: representative.id,
      representativeProductSlug: representative.slug,
      representativeProductName: representative.name,
      unit: representative.unit,
    };
  };
  const moverGroupsDown = changes.filter((item) => (item.dayPct ?? 0) < 0)
    .sort((a, b) => (a.dayPct ?? 0) - (b.dayPct ?? 0)).slice(0, 6).map(toMover);
  const moverGroupsUp = changes.filter((item) => (item.dayPct ?? 0) > 0)
    .sort((a, b) => (b.dayPct ?? 0) - (a.dayPct ?? 0)).slice(0, 6).map(toMover);
  const moverDownIds = moverGroupsDown.map((item) => item.representativeProductId);
  const moverUpIds = moverGroupsUp.map((item) => item.representativeProductId);
  const volatile = [...groups.values()].filter((group) => group.products.some((product) => product.has_listings)).map((group) => {
    const series = group.series;
    const returns: number[] = [];
    for (let index = 1; index < series.length; index += 1) {
      if (series[index - 1].v > 0) returns.push((series[index].v - series[index - 1].v) / series[index - 1].v);
    }
    const mean = returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : 0;
    const volatility = returns.length
      ? Math.sqrt(returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / returns.length) * 100
      : 0;
    const representative = pickRepresentativeProduct(group.products, productSeries, pctChangeLast(series, 1) ?? 0);
    return {
      groupKey: group.groupKey,
      genericSlug: group.genericSlug,
      name: group.name,
      slug: representative.slug,
      productName: representative.name,
      emoji: group.emoji,
      unit: representative.unit,
      vol: +volatility.toFixed(2),
    };
  }).filter((item) => item.vol > 0).sort((a, b) => b.vol - a.vol).slice(0, 6);
  const shopIndexes = [...shops.values()].map((shop) => ({
    ...shop, change7: pctChangeLast(shop.series, 7),
  })).sort((a, b) => b.listings - a.listings);
  const dayPcts = changes.map((item) => item.dayPct).filter((value): value is number => value != null);

  return {
    marketIndex,
    categoryIndexes,
    moverUpIds,
    moverDownIds,
    moverGroupsUp,
    moverGroupsDown,
    volatile,
    shopIndexes,
    stats: {
      products: products.length,
      trendGroups: groups.size,
      genericGroups: [...groups.values()].filter((group) => group.genericSlug != null).length,
      groupedProducts: products.filter((product) => product.generic_id != null).length,
      dropping: dayPcts.filter((value) => value < 0).length,
      rising: dayPcts.filter((value) => value > 0).length,
      avgDayPct: dayPcts.length ? +(dayPcts.reduce((sum, value) => sum + value, 0) / dayPcts.length).toFixed(2) : null,
    },
  };
}
