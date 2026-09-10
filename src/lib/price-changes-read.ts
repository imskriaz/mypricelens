import { Prisma } from "@prisma/client";
import { db } from "./db";
import { addDays, dayKey } from "./format";
import { PUBLISHED_PRICE_SOURCES } from "./price-provenance";

type Options = {
  date?: string;
  dir?: "all" | "up" | "down";
  category?: string;
  mode?: "day" | "range";
  from?: string;
  to?: string;
};

type RawChange = {
  listing_id: string | null;
  product_id: string | null;
  product_slug: string | null;
  product_name: string | null;
  emoji: string | null;
  unit: string | null;
  category_slug: string | null;
  category_name: string | null;
  shop_id: string | null;
  shop_key: string | null;
  shop_slug: string | null;
  shop_name: string | null;
  shop_tagline: string | null;
  shop_color: string | null;
  shop_website: string | null;
  delivery_mode: string | null;
  delivery_amount: number | null;
  delivery_min_order: number | null;
  delivery_free_over: number | null;
  delivery_note: string | null;
  from_price: number | null;
  to_price: number | null;
  change: number | null;
  pct: number | null;
  ups: number | bigint;
  downs: number | bigint;
  all_count: number | bigint;
};

export type TargetedPriceChanges = {
  date: string;
  from: string;
  to: string;
  mode: "day" | "range";
  rows: {
    productId: string;
    productSlug: string;
    productName: string;
    emoji: string;
    unit: string;
    categorySlug: string;
    categoryName: string;
    shop: {
      id: string; key: string; slug: string; name: string; tagline: string | null; color: string; website: string;
      deliveryMode: string; deliveryAmount: number; deliveryMinOrder: number | null; deliveryFreeOver: number | null; deliveryNote: string | null;
    };
    from: number;
    to: number;
    change: number;
    pct: number;
  }[];
  ups: number;
  downs: number;
  flats: number;
  availableDates: string[];
};

function axisForNow(now: Date) {
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  return Array.from({ length: 30 }, (_, index) => dayKey(addDays(today, index - 29)));
}

async function latestAvailableDay(countryId: string, since: Date, axisStart: string, axisEnd: string) {
  const sources = Prisma.join(PUBLISHED_PRICE_SOURCES.map((source) => Prisma.sql`${source}`));
  const result = await db.$queryRaw<{ day: string | null }[]>(Prisma.sql`
    SELECT TO_CHAR(MAX((price."recordedAt" AT TIME ZONE 'UTC')::date), 'YYYY-MM-DD') AS day
    FROM "PriceRecord" price
    JOIN "Listing" listing ON listing."id" = price."listingId" AND listing."status" = 'ACTIVE'
    JOIN "Shop" shop ON shop."id" = listing."shopId" AND shop."status" = 'ACTIVE'
    WHERE shop."countryId" = ${countryId} AND price."recordedAt" >= ${since}
      AND price."source" IN (${sources})
      AND (price."recordedAt" AT TIME ZONE 'UTC')::date BETWEEN ${axisStart}::date AND ${axisEnd}::date
  `);
  return result[0]?.day ?? axisEnd;
}

/** Collapse provider history to the bounded, ordered change rows in SQL. */
export async function loadTargetedPriceChanges(
  countryId: string,
  opts: Options,
  limit: number,
): Promise<TargetedPriceChanges> {
  const now = new Date();
  const historySince = addDays(now, -45);
  const axis = axisForNow(now);
  const mode: "day" | "range" = opts.mode === "range" ? "range" : "day";
  let to: string;
  let from: string;
  if (mode === "range") {
    to = opts.to && axis.includes(opts.to) ? opts.to : axis[axis.length - 1];
    from = opts.from && axis.includes(opts.from) ? opts.from : axis[0];
    if (from > to) [from, to] = [to, from];
  } else {
    to = opts.date ?? axis[axis.length - 1];
    if (!axis.includes(to)) to = await latestAvailableDay(countryId, historySince, axis[0], axis[axis.length - 1]);
    from = [...axis].reverse().find((day) => day < to) ?? to;
  }

  const sources = Prisma.join(PUBLISHED_PRICE_SOURCES.map((source) => Prisma.sql`${source}`));
  const filters: Prisma.Sql[] = [Prisma.sql`current_price.price <> base_price.price`];
  if (opts.category) filters.push(Prisma.sql`COALESCE(parent_category."slug", leaf_category."slug") = ${opts.category}`);
  if (opts.dir === "up") filters.push(Prisma.sql`current_price.price > base_price.price`);
  if (opts.dir === "down") filters.push(Prisma.sql`current_price.price < base_price.price`);
  const boundedLimit = Math.max(0, Math.floor(limit));
  const toStart = new Date(`${to}T00:00:00.000Z`);
  const toEnd = addDays(toStart, 1);
  const fromEnd = addDays(new Date(`${from}T00:00:00.000Z`), 1);
  const raw = await db.$queryRaw<RawChange[]>(Prisma.sql`
    WITH active_listings AS MATERIALIZED (
      SELECT listing."id" AS listing_id, listing."productId" AS product_id,
        shop."id" AS shop_id, shop."key" AS shop_key, shop."slug" AS shop_slug, shop."name" AS shop_name,
        shop."tagline" AS shop_tagline, shop."color" AS shop_color, shop."website" AS shop_website,
        shop."deliveryMode" AS delivery_mode, shop."deliveryAmount" AS delivery_amount,
        shop."deliveryMinOrder" AS delivery_min_order, shop."deliveryFreeOver" AS delivery_free_over,
        shop."deliveryNote" AS delivery_note
      FROM "Listing" listing
      JOIN "Shop" shop ON shop."id" = listing."shopId"
      WHERE listing."status" = 'ACTIVE' AND shop."status" = 'ACTIVE' AND shop."countryId" = ${countryId}
    ),
    with_current AS MATERIALIZED (
      SELECT active_listings.*, current_record.price, current_record.in_stock
      FROM active_listings
      JOIN LATERAL (
        SELECT price."price", price."inStock" AS in_stock
        FROM "PriceRecord" price
        WHERE price."listingId" = active_listings.listing_id
          AND price."recordedAt" >= ${toStart} AND price."recordedAt" < ${toEnd}
          AND price."source" IN (${sources})
        ORDER BY price."recordedAt" DESC LIMIT 1
      ) current_record ON true
    ),
    candidate AS (
      SELECT current_price.*, product."slug" AS product_slug, product."name" AS product_name,
        product."emoji", product."unit",
        COALESCE(parent_category."slug", leaf_category."slug") AS category_slug,
        COALESCE(parent_category."name", leaf_category."name") AS category_name,
        base_price.price AS from_price,
        current_price.price - base_price.price AS change,
        ((current_price.price - base_price.price) / base_price.price) * 100 AS pct
      FROM with_current current_price
      JOIN "Product" product ON product."id" = current_price.product_id AND product."status" = 'ACTIVE'
      JOIN "Category" leaf_category ON leaf_category."id" = product."categoryId"
      LEFT JOIN "Category" parent_category ON parent_category."id" = leaf_category."parentId"
      JOIN LATERAL (
        SELECT price."price", price."inStock" AS in_stock
        FROM "PriceRecord" price
        WHERE price."listingId" = current_price.listing_id
          AND price."recordedAt" >= ${historySince} AND price."recordedAt" < ${fromEnd}
          AND price."source" IN (${sources})
        ORDER BY price."recordedAt" DESC LIMIT 1
      ) base_price ON base_price.in_stock
      WHERE base_price.price <> 0 AND ${Prisma.join(filters, " AND ")}
    ),
    summary AS (
      SELECT COUNT(*) FILTER (WHERE change > 0)::int AS ups,
        COUNT(*) FILTER (WHERE change < 0)::int AS downs
      FROM candidate
    ),
    all_rows AS (
      SELECT COUNT(*)::int AS all_count FROM with_current
    ),
    ranked AS (
      SELECT candidate.*, ROW_NUMBER() OVER (ORDER BY ABS(candidate.pct) DESC, candidate.listing_id ASC) AS ordinal
      FROM candidate
    )
    SELECT ranked.listing_id, ranked.product_id, ranked.product_slug, ranked.product_name, ranked.emoji, ranked.unit,
      ranked.category_slug, ranked.category_name, ranked.shop_id, ranked.shop_key, ranked.shop_slug, ranked.shop_name,
      ranked.shop_tagline, ranked.shop_color, ranked.shop_website, ranked.delivery_mode, ranked.delivery_amount,
      ranked.delivery_min_order, ranked.delivery_free_over, ranked.delivery_note, ranked.from_price,
      ranked.price AS to_price, ranked.change, ranked.pct, summary.ups, summary.downs, all_rows.all_count
    FROM summary CROSS JOIN all_rows
    LEFT JOIN ranked ON ranked.ordinal <= ${boundedLimit}
    ORDER BY ranked.ordinal ASC NULLS LAST
  `);
  const ups = Number(raw[0]?.ups ?? 0);
  const downs = Number(raw[0]?.downs ?? 0);
  const allCount = Number(raw[0]?.all_count ?? 0);
  const rows = raw.flatMap((row) => row.product_id != null && row.product_slug != null && row.product_name != null && row.emoji != null && row.unit != null
    && row.category_slug != null && row.category_name != null && row.shop_id != null && row.shop_key != null && row.shop_slug != null && row.shop_name != null
    && row.shop_color != null && row.shop_website != null && row.delivery_mode != null && row.delivery_amount != null
    && row.from_price != null && row.to_price != null && row.change != null && row.pct != null
    ? [{
        productId: row.product_id, productSlug: row.product_slug, productName: row.product_name,
        emoji: row.emoji, unit: row.unit, categorySlug: row.category_slug, categoryName: row.category_name,
        shop: {
          id: row.shop_id, key: row.shop_key, slug: row.shop_slug, name: row.shop_name, tagline: row.shop_tagline,
          color: row.shop_color, website: row.shop_website, deliveryMode: row.delivery_mode,
          deliveryAmount: Number(row.delivery_amount), deliveryMinOrder: row.delivery_min_order == null ? null : Number(row.delivery_min_order),
          deliveryFreeOver: row.delivery_free_over == null ? null : Number(row.delivery_free_over), deliveryNote: row.delivery_note,
        },
        from: Number(row.from_price), to: Number(row.to_price), change: Number(row.change), pct: Number(row.pct),
      }]
    : []);
  return {
    date: to, from, to, mode, rows, ups, downs,
    flats: Math.max(0, allCount - ups - downs),
    availableDates: axis.slice().reverse(),
  };
}
