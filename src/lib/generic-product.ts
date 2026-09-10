import { Prisma } from "@prisma/client";
import { db } from "./db";
import { PUBLISHED_PRICE_SOURCES, publishedPriceCutoff } from "./price-provenance";

export type GenericProductDetail = {
  generic: { id: string; slug: string; name: string; path: string[] };
  category: { slug: string; name: string; emoji: string; parent: { slug: string; name: string; emoji: string } | null };
  productCount: number;
  supplierCount: number;
  products: Array<{
    slug: string; name: string; brand: string | null; unit: string; emoji: string;
    imageUrl: string | null; bestPrice: number | null; bestShop: string | null; supplierCount: number;
  }>;
  suppliers: Array<{ slug: string; name: string; color: string; productCount: number; lowestPrice: number | null }>;
  trend: Array<{ d: string; v: number }>;
  changes: Array<{ day: string; productSlug: string; productName: string; shopName: string; from: number; to: number; pct: number }>;
};

export type GenericProductCard = {
  id: string;
  slug: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  categoryEmoji: string;
  parentCategorySlug: string | null;
  parentCategoryName: string | null;
  productCount: number;
  supplierCount: number;
  bestPrice: number | null;
  imageUrl: string | null;
  lastObservedAt: string;
};

export type GenericProductQuery = {
  q?: string; category?: string; sub?: string; shop?: string; brand?: string; unit?: string;
  minPrice?: number; maxPrice?: number; inStock?: boolean; hasCommunity?: boolean;
  sort?: string; page?: number; perPage?: number;
};

export type GenericDetailQuery = {
  q?: string; shop?: string; brand?: string; unit?: string;
  minPrice?: number; maxPrice?: number; inStock?: boolean;
};

const sources = Prisma.join(PUBLISHED_PRICE_SOURCES.map((source) => Prisma.sql`${source}`));

export async function getGenericProductCards(countryId: string, query: GenericProductQuery = {}) {
  const page = Math.max(1, query.page ?? 1);
  const perPage = Math.min(60, Math.max(1, query.perPage ?? 24));
  const evidence = { status: "ACTIVE" as const, shop: { status: "ACTIVE" as const, countryId, slug: query.shop || undefined }, priceRecords: { some: { source: { in: [...PUBLISHED_PRICE_SOURCES] } } } };
  const where: Prisma.ProductWhereInput = {
    countryId, status: "ACTIVE",
    canonicalProduct: { genericProduct: { active: true, NOT: [{ slug: { startsWith: "category-" } }, { slug: { startsWith: "auto-" } }] } },
    listings: { some: evidence },
    ...(query.hasCommunity ? { reports: { some: {} } } : {}),
    ...(query.brand ? { brand: { equals: query.brand, mode: "insensitive" } } : {}),
    ...(query.unit ? { unit: query.unit } : {}),
    ...(query.sub ? { category: { slug: query.sub } } : query.category ? { category: { OR: [{ slug: query.category }, { parent: { slug: query.category } }] } } : {}),
  };
  if (query.q?.trim()) where.AND = [{ OR: [{ name: { contains: query.q.trim(), mode: "insensitive" } }, { brand: { contains: query.q.trim(), mode: "insensitive" } }, { canonicalProduct: { genericProduct: { name: { contains: query.q.trim(), mode: "insensitive" } } } }] }];
  const products = await db.product.findMany({
    where,
    select: {
      id: true, imageUrl: true,
      category: { select: { slug: true, name: true, emoji: true, parent: { select: { slug: true, name: true } } } },
      canonicalProduct: { select: { genericProduct: { select: { id: true, slug: true, name: true } } } },
      listings: { where: { status: "ACTIVE", shop: { status: "ACTIVE", countryId }, priceRecords: { some: { source: { in: [...PUBLISHED_PRICE_SOURCES] } } } }, select: { shopId: true, inStock: true, priceRecords: { where: { source: { in: [...PUBLISHED_PRICE_SOURCES] } }, orderBy: { recordedAt: "desc" }, take: 1, select: { price: true, recordedAt: true } } } },
    },
  });
  type Group = GenericProductCard & { productIds: Set<string>; supplierIds: Set<string> };
  const groups = new Map<string, Group>(); const cutoff = publishedPriceCutoff().getTime();
  for (const product of products) {
    const generic = product.canonicalProduct?.genericProduct; if (!generic) continue;
    let group = groups.get(generic.id); if (!group) { group = { id: generic.id, slug: generic.slug, name: generic.name, categorySlug: product.category.slug, categoryName: product.category.name, categoryEmoji: product.category.emoji, parentCategorySlug: product.category.parent?.slug ?? null, parentCategoryName: product.category.parent?.name ?? null, productCount: 0, supplierCount: 0, bestPrice: null, imageUrl: product.imageUrl, lastObservedAt: new Date(0).toISOString(), productIds: new Set(), supplierIds: new Set() }; groups.set(generic.id, group); }
    group.productIds.add(product.id); if (!group.imageUrl && product.imageUrl) group.imageUrl = product.imageUrl;
    for (const listing of product.listings) { const latest = listing.priceRecords[0]; if (!latest) continue; if (latest.recordedAt.toISOString() > group.lastObservedAt) group.lastObservedAt = latest.recordedAt.toISOString(); if (listing.inStock && latest.recordedAt.getTime() >= cutoff) { group.supplierIds.add(listing.shopId); group.bestPrice = group.bestPrice == null ? latest.price : Math.min(group.bestPrice, latest.price); } }
  }
  let filtered = [...groups.values()].map((group) => ({ ...group, productCount: group.productIds.size, supplierCount: group.supplierIds.size }));
  if (query.inStock) filtered = filtered.filter((row) => row.bestPrice != null);
  if (query.minPrice != null) filtered = filtered.filter((row) => row.bestPrice != null && Number(row.bestPrice) >= query.minPrice!);
  if (query.maxPrice != null) filtered = filtered.filter((row) => row.bestPrice != null && Number(row.bestPrice) <= query.maxPrice!);
  filtered.sort((a, b) => {
    if (query.sort === "price-asc") return (a.bestPrice ?? Infinity) - (b.bestPrice ?? Infinity) || a.name.localeCompare(b.name);
    if (query.sort === "price-desc") return (b.bestPrice ?? -1) - (a.bestPrice ?? -1) || a.name.localeCompare(b.name);
    if (query.sort === "name") return a.name.localeCompare(b.name);
    return b.productCount - a.productCount || b.supplierCount - a.supplierCount || a.name.localeCompare(b.name);
  });
  const total = filtered.length;
  return {
    items: filtered.slice((page - 1) * perPage, page * perPage).map(({ productIds: _productIds, supplierIds: _supplierIds, ...row }) => row),
    total, page, perPage,
  };
}

export async function getGenericProductDetail(
  countryId: string,
  slug: string,
  page = 1,
  perPage = 24,
  query: GenericDetailQuery = {},
): Promise<GenericProductDetail | null> {
  // Category fallback nodes are internal classification defaults, not generic
  // products. They must never be addressable as a generic product page.
  if (slug.startsWith("category-")) return null;
  const generic = await db.genericProduct.findFirst({
    where: { slug, active: true },
    include: { categoryIdentity: true, parent: { include: { parent: true } }, children: { where: { active: true }, select: { id: true } } },
  });
  if (!generic) return null;

  const allGenerics = await db.genericProduct.findMany({ where: { active: true }, select: { id: true, parentId: true } });
  const ids = new Set([generic.id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const row of allGenerics) {
      if (row.parentId && ids.has(row.parentId) && !ids.has(row.id)) { ids.add(row.id); grew = true; }
    }
  }
  const genericIds = [...ids];
  const pricedProductWhere: Prisma.ProductWhereInput = {
    countryId,
    status: "ACTIVE" as const,
    canonicalProduct: { genericProductId: { in: genericIds } },
    listings: { some: {
      status: "ACTIVE", inStock: query.inStock ? true : undefined,
      shop: { status: "ACTIVE", countryId, slug: query.shop || undefined },
      priceRecords: { some: {
        source: { in: [...PUBLISHED_PRICE_SOURCES] },
        price: { gte: query.minPrice, lte: query.maxPrice },
      } },
    } },
  };
  const andFilters: Prisma.ProductWhereInput[] = [];
  if (query.q?.trim()) andFilters.push({ OR: [{ name: { contains: query.q.trim(), mode: "insensitive" } }, { slug: { contains: query.q.trim(), mode: "insensitive" } }] });
  if (query.brand) andFilters.push({ brand: { equals: query.brand, mode: "insensitive" } });
  if (query.unit) andFilters.push({ unit: query.unit });
  if (andFilters.length) pricedProductWhere.AND = andFilters;
  const category = await db.category.findUnique({
    where: { countryId_canonicalCategoryId: { countryId, canonicalCategoryId: generic.categoryIdentityId } },
    include: { parent: true },
  });
  if (!category) return null;

  const [productCount, supplierCount, products, suppliers, trendRows, changeRows] = await Promise.all([
    db.product.count({ where: pricedProductWhere }),
    db.shop.count({ where: { countryId, status: "ACTIVE", listings: { some: { status: "ACTIVE", product: pricedProductWhere, priceRecords: { some: { source: { in: [...PUBLISHED_PRICE_SOURCES] } } } } } } }),
    db.product.findMany({
      where: pricedProductWhere,
      orderBy: [{ name: "asc" }, { id: "asc" }], skip: (Math.max(1, page) - 1) * perPage, take: perPage,
      select: {
        slug: true, name: true, brand: true, unit: true, emoji: true, imageUrl: true,
        listings: {
          where: { status: "ACTIVE", inStock: true, shop: { status: "ACTIVE" } },
          select: { shop: { select: { name: true } }, priceRecords: { where: { source: { in: [...PUBLISHED_PRICE_SOURCES] }, recordedAt: { gte: publishedPriceCutoff() } }, orderBy: { recordedAt: "desc" }, take: 1, select: { price: true } } },
        },
      },
    }),
    db.$queryRaw<Array<{ slug: string; name: string; color: string; product_count: number; lowest_price: number | null }>>(Prisma.sql`
      WITH latest AS (
        SELECT DISTINCT ON (listing."id") listing."id", listing."shopId", listing."productId", price."price"
        FROM "Listing" listing
        JOIN "Product" product ON product."id" = listing."productId"
        JOIN "PriceRecord" price ON price."listingId" = listing."id"
        WHERE product."countryId" = ${countryId} AND product."status" = 'ACTIVE'
          AND product."canonicalProductId" IN (SELECT "id" FROM "ProductIdentity" WHERE "genericProductId" IN (${Prisma.join(genericIds)}))
          AND listing."status" = 'ACTIVE' AND listing."inStock" = true
          AND price."source" IN (${sources}) AND price."recordedAt" >= ${publishedPriceCutoff()}
        ORDER BY listing."id", price."recordedAt" DESC
      )
      SELECT shop."slug", shop."name", shop."color", COUNT(DISTINCT latest."productId")::int AS product_count,
        MIN(latest."price")::double precision AS lowest_price
      FROM latest JOIN "Shop" shop ON shop."id" = latest."shopId"
      WHERE shop."status" = 'ACTIVE'
      GROUP BY shop."id", shop."slug", shop."name", shop."color"
      ORDER BY product_count DESC, shop."name" ASC
    `),
    db.$queryRaw<Array<{ day: string; value: number }>>(Prisma.sql`
      WITH daily_product AS (
        SELECT product."id" AS product_id, DATE(price."recordedAt") AS day, MIN(price."price")::double precision AS price
        FROM "Product" product
        JOIN "Listing" listing ON listing."productId" = product."id" AND listing."status" = 'ACTIVE'
        JOIN "PriceRecord" price ON price."listingId" = listing."id"
        WHERE product."countryId" = ${countryId} AND product."status" = 'ACTIVE'
          AND product."canonicalProductId" IN (SELECT "id" FROM "ProductIdentity" WHERE "genericProductId" IN (${Prisma.join(genericIds)}))
          AND price."source" IN (${sources}) AND price."recordedAt" >= CURRENT_DATE - INTERVAL '89 days'
        GROUP BY product."id", DATE(price."recordedAt")
      ), base AS (
        SELECT DISTINCT ON (product_id) product_id, price AS base_price
        FROM daily_product ORDER BY product_id, day
      )
      SELECT TO_CHAR(daily.day, 'YYYY-MM-DD') AS day,
        (AVG(daily.price / NULLIF(base.base_price, 0)) * 100)::double precision AS value
      FROM daily_product daily JOIN base ON base.product_id = daily.product_id
      GROUP BY daily.day ORDER BY daily.day
    `),
    db.$queryRaw<Array<{ day: string; product_slug: string; product_name: string; shop_name: string; old_price: number; new_price: number }>>(Prisma.sql`
      SELECT TO_CHAR(change."createdAt", 'YYYY-MM-DD') AS day, product."slug" AS product_slug,
        product."name" AS product_name, shop."name" AS shop_name,
        change."oldPrice"::double precision AS old_price, change."newPrice"::double precision AS new_price
      FROM "PriceChangeLog" change
      JOIN "Listing" listing ON listing."id" = change."listingId"
      JOIN "Product" product ON product."id" = listing."productId"
      JOIN "Shop" shop ON shop."id" = change."shopId"
      WHERE product."countryId" = ${countryId}
        AND product."canonicalProductId" IN (SELECT "id" FROM "ProductIdentity" WHERE "genericProductId" IN (${Prisma.join(genericIds)}))
        AND change."oldInStock" = true AND change."newInStock" = true
      ORDER BY change."createdAt" DESC LIMIT 30
    `),
  ]);

  if (productCount === 0) return null;
  const path = [generic.parent?.parent?.name, generic.parent?.name, generic.name].filter((value): value is string => Boolean(value));
  return {
    generic: { id: generic.id, slug: generic.slug, name: generic.name, path },
    category: { slug: category.slug, name: category.name, emoji: category.emoji, parent: category.parent ? { slug: category.parent.slug, name: category.parent.name, emoji: category.parent.emoji } : null },
    productCount,
    supplierCount,
    products: products.map((product) => {
      const offers = product.listings.flatMap((listing) => listing.priceRecords.map((price) => ({ price: price.price, shop: listing.shop.name }))).sort((a, b) => a.price - b.price);
      return { slug: product.slug, name: product.name, brand: product.brand, unit: product.unit, emoji: product.emoji, imageUrl: product.imageUrl, bestPrice: offers[0]?.price ?? null, bestShop: offers[0]?.shop ?? null, supplierCount: offers.length };
    }),
    suppliers: suppliers.map((row) => ({ slug: row.slug, name: row.name, color: row.color, productCount: Number(row.product_count), lowestPrice: row.lowest_price == null ? null : Number(row.lowest_price) })),
    trend: trendRows.map((row) => ({ d: row.day, v: +Number(row.value).toFixed(2) })),
    changes: changeRows.map((row) => ({ day: row.day, productSlug: row.product_slug, productName: row.product_name, shopName: row.shop_name, from: Number(row.old_price), to: Number(row.new_price), pct: row.old_price ? +(((row.new_price - row.old_price) / row.old_price) * 100).toFixed(2) : 0 })),
  };
}
