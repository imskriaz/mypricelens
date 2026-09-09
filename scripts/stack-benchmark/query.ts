import type { PrismaClient } from "@prisma/client";
import type { Pool } from "pg";
import {
  PUBLISHED_PRICE_SOURCES,
  normalizeCards,
  type BenchmarkRequest,
  type ProductCard,
  type QueryResult,
} from "./contract";

type SqlRow = {
  id: string;
  slug: string;
  name: string;
  unit: string;
  category_slug: string;
  category_name: string;
  best_price: number | null;
  best_shop_name: string | null;
  provider_count: number | bigint;
  catalog_rows: number | bigint;
};

export const PRODUCT_CARD_SQL = `
WITH matching_products AS (
  SELECT
    p."id", p."slug", p."name", p."unit",
    c."slug" AS category_slug, c."name" AS category_name,
    count(*) OVER ()::int AS catalog_rows
  FROM "Product" p
  JOIN "Country" country ON country."id" = p."countryId"
  JOIN "Category" c ON c."id" = p."categoryId"
  WHERE country."slug" = $1 AND p."status" <> 'HIDDEN'
  ORDER BY p."name", p."id"
  LIMIT $2 OFFSET $3
), latest_provider_price AS (
  SELECT DISTINCT ON (listing."id")
    listing."productId" AS product_id,
    price."price", price."inStock" AS in_stock,
    shop."name" AS shop_name
  FROM "Listing" listing
  JOIN matching_products product ON product."id" = listing."productId"
  JOIN "Shop" shop ON shop."id" = listing."shopId"
  JOIN "PriceRecord" price ON price."listingId" = listing."id"
  WHERE listing."status" = 'ACTIVE'
    AND shop."status" = 'ACTIVE'
    AND price."source" = ANY($4::text[])
    AND price."recordedAt" >= $5
  ORDER BY listing."id", price."recordedAt" DESC
)
SELECT
  product."id", product."slug", product."name", product."unit",
  product.category_slug, product.category_name,
  (array_agg(latest."price" ORDER BY latest."price")
    FILTER (WHERE latest.in_stock = true))[1] AS best_price,
  (array_agg(latest.shop_name ORDER BY latest."price")
    FILTER (WHERE latest.in_stock = true))[1] AS best_shop_name,
  count(latest.product_id)::int AS provider_count,
  product.catalog_rows
FROM matching_products product
LEFT JOIN latest_provider_price latest ON latest.product_id = product."id"
GROUP BY product."id", product."slug", product."name", product."unit",
  product.category_slug, product.category_name, product.catalog_rows
ORDER BY product."name", product."id"`;

function rowsToResult(rows: SqlRow[]): QueryResult {
  const cards = normalizeCards(rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    unit: row.unit,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    bestPrice: row.best_price,
    bestShopName: row.best_shop_name,
    providerCount: Number(row.provider_count),
  })));
  return { cards, catalogRows: Number(rows[0]?.catalog_rows ?? 0) };
}

export async function queryWithPrismaOrm(
  db: PrismaClient,
  request: BenchmarkRequest,
): Promise<QueryResult> {
  const where = {
    country: { slug: request.countrySlug },
    status: { not: "HIDDEN" },
  } as const;
  const [catalogRows, rows] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: request.offset,
      take: request.limit,
      select: {
        id: true,
        slug: true,
        name: true,
        unit: true,
        category: { select: { slug: true, name: true } },
        listings: {
          where: { status: "ACTIVE", shop: { status: "ACTIVE" } },
          select: {
            shop: { select: { name: true } },
            priceRecords: {
              where: {
                source: { in: [...PUBLISHED_PRICE_SOURCES] },
                recordedAt: { gte: request.cutoff },
              },
              orderBy: { recordedAt: "desc" },
              take: 1,
              select: { price: true, inStock: true },
            },
          },
        },
      },
    }),
  ]);

  const cards: ProductCard[] = rows.map((row) => {
    const current = row.listings.flatMap((listing) => listing.priceRecords.map((record) => ({
      price: record.price,
      inStock: record.inStock,
      shopName: listing.shop.name,
    })));
    const available = current.filter((record) => record.inStock).sort((a, b) => a.price - b.price);
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      unit: row.unit,
      categorySlug: row.category.slug,
      categoryName: row.category.name,
      bestPrice: available[0]?.price ?? null,
      bestShopName: available[0]?.shopName ?? null,
      providerCount: current.length,
    };
  });
  return { cards: normalizeCards(cards), catalogRows };
}

export async function queryWithPrismaSql(
  db: PrismaClient,
  request: BenchmarkRequest,
): Promise<QueryResult> {
  // The SQL text is a source constant and every dynamic value is sent as a
  // protocol parameter. Using this Prisma API avoids importing Prisma's SQL
  // template runtime into the direct-pg benchmark processes.
  const rows = await db.$queryRawUnsafe<SqlRow[]>(
    PRODUCT_CARD_SQL,
    request.countrySlug,
    request.limit,
    request.offset,
    [...PUBLISHED_PRICE_SOURCES],
    request.cutoff,
  );
  return rowsToResult(rows);
}

export async function queryWithPg(pool: Pool, request: BenchmarkRequest): Promise<QueryResult> {
  const result = await pool.query<SqlRow>(PRODUCT_CARD_SQL, [
    request.countrySlug,
    request.limit,
    request.offset,
    [...PUBLISHED_PRICE_SOURCES],
    request.cutoff,
  ]);
  return rowsToResult(result.rows);
}
