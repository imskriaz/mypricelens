import { config as loadEnv } from "dotenv";
import { Prisma } from "@prisma/client";

loadEnv({ path: ".env.local", quiet: true });

const EXPECTED_COUNTRIES = ["bd", "in", "np", "pk", "lk"] as const;
const EXPECTED_SHOPS_PER_COUNTRY = 5;
const MAX_PROVIDER_PRICE = 100_000_000;

type Violation = { check: string; count: number };

async function main() {
  const { db } = await import("../src/lib/db");
  const violations: Violation[] = [];

  const countries = await db.country.findMany({
    where: { slug: { in: [...EXPECTED_COUNTRIES] } },
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      slug: true,
      active: true,
      shops: {
        where: { status: "ACTIVE" },
        select: { syncEnabled: true, harvestDefinition: { select: { enabled: true } } },
      },
    },
  });

  if (countries.length !== EXPECTED_COUNTRIES.length) {
    violations.push({ check: "all supported countries exist", count: EXPECTED_COUNTRIES.length - countries.length });
  }
  for (const country of countries) {
    if (!country.active) violations.push({ check: `${country.slug} is active`, count: 1 });
    if (country.shops.length !== EXPECTED_SHOPS_PER_COUNTRY) {
      violations.push({ check: `${country.slug} has exactly ${EXPECTED_SHOPS_PER_COUNTRY} active shops`, count: Math.abs(country.shops.length - EXPECTED_SHOPS_PER_COUNTRY) });
    }
    const missingDefinitions = country.shops.filter((shop) => !shop.harvestDefinition).length;
    if (missingDefinitions) violations.push({ check: `${country.slug} shops have harvest definitions`, count: missingDefinitions });
    const enablementMismatch = country.shops.filter((shop) => shop.harvestDefinition && shop.syncEnabled !== shop.harvestDefinition.enabled).length;
    if (enablementMismatch) violations.push({ check: `${country.slug} shop/definition enablement agrees`, count: enablementMismatch });
  }

  const duplicateCountryProducts = await db.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
    SELECT COUNT(*)::bigint AS count FROM (
      SELECT "countryId", "canonicalProductId"
      FROM "Product"
      WHERE "canonicalProductId" IS NOT NULL
      GROUP BY "countryId", "canonicalProductId"
      HAVING COUNT(*) > 1
    ) duplicates
  `);
  const duplicateCount = Number(duplicateCountryProducts[0]?.count ?? 0);
  if (duplicateCount) violations.push({ check: "one product row per global identity and country", count: duplicateCount });

  const checks: Array<{ check: string; query: Prisma.Sql }> = [
    {
      check: "provider products have a global identity",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "Product" WHERE "origin"='PROVIDER' AND "canonicalProductId" IS NULL`,
    },
    {
      check: "provider identities are country-neutral",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "ProductIdentity" identity WHERE identity."countryId" IS NOT NULL AND EXISTS (SELECT 1 FROM "Product" product WHERE product."canonicalProductId"=identity."id" AND product."origin"='PROVIDER')`,
    },
    {
      check: "provider identities have a generic product",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "ProductIdentity" identity LEFT JOIN "GenericProduct" generic ON generic.id=identity."genericProductId" WHERE EXISTS (SELECT 1 FROM "Product" product WHERE product."canonicalProductId"=identity."id" AND product."origin"='PROVIDER') AND (identity."genericProductId" IS NULL OR generic.slug LIKE 'category-%')`,
    },
    {
      check: "exact normalized product identity is unique",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM (SELECT lower(regexp_replace("canonicalName", '[^a-zA-Z0-9]+', '', 'g')), lower(regexp_replace(COALESCE("canonicalUnit", ''), '\\s+', '', 'g')) FROM "ProductIdentity" WHERE EXISTS (SELECT 1 FROM "Product" WHERE "canonicalProductId"="ProductIdentity"."id") GROUP BY 1,2 HAVING COUNT(*) > 1) duplicates`,
    },
    {
      check: "same global identity uses one canonical category across countries",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM (SELECT p."canonicalProductId" FROM "Product" p JOIN "Category" c ON c.id=p."categoryId" WHERE p."canonicalProductId" IS NOT NULL GROUP BY p."canonicalProductId" HAVING COUNT(DISTINCT c."canonicalCategoryId") > 1) inconsistent`,
    },
    {
      check: "uncategorized products are absent",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "Product" p JOIN "Category" c ON c.id=p."categoryId" WHERE c.slug='uncategorized'`,
    },
    {
      check: "Groceries top category exists in every country",
      query: Prisma.sql`SELECT GREATEST(0, 5 - COUNT(DISTINCT c."countryId"))::bigint AS count FROM "Category" c WHERE c.slug='groceries' AND c."parentId" IS NULL AND c.status='ACTIVE'`,
    },
    {
      check: "Rice & grains is a Groceries subcategory in every country",
      query: Prisma.sql`SELECT GREATEST(0, 5 - COUNT(DISTINCT child."countryId"))::bigint AS count FROM "Category" child JOIN "Category" parent ON parent.id=child."parentId" WHERE child.slug='rice-grains' AND parent.slug='groceries' AND child.status='ACTIVE'`,
    },
    {
      check: "Atta is a generic product under Rice & grains",
      query: Prisma.sql`SELECT CASE WHEN EXISTS (SELECT 1 FROM "GenericProduct" g JOIN "CategoryIdentity" ci ON ci.id=g."categoryIdentityId" WHERE g.slug='atta' AND ci.slug='rice-grains' AND g."parentId" IS NULL AND g.active=true) THEN 0 ELSE 1 END::bigint AS count`,
    },
    {
      check: "product category belongs to product country",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "Product" p JOIN "Category" c ON c."id"=p."categoryId" WHERE p."countryId"<>c."countryId"`,
    },
    {
      check: "listing shop and product belong to the same country",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "Listing" l JOIN "Product" p ON p."id"=l."productId" JOIN "Shop" s ON s."id"=l."shopId" WHERE p."countryId"<>s."countryId"`,
    },
    {
      check: "listing source agrees with linked listing and product",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "ListingSource" src LEFT JOIN "Listing" l ON l."id"=src."listingId" WHERE (l."id" IS NOT NULL AND (src."shopId"<>l."shopId" OR (src."productId" IS NOT NULL AND src."productId"<>l."productId")))`,
    },
    {
      check: "listing source shop and product belong to the same country",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "ListingSource" src JOIN "Product" p ON p."id"=src."productId" JOIN "Shop" s ON s."id"=src."shopId" WHERE p."countryId"<>s."countryId"`,
    },
    {
      check: "classified active sources link both exact product and listing",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "ListingSource" WHERE "status"='ACTIVE' AND "origin"='DISCOVERED' AND ("productId" IS NULL OR "listingId" IS NULL)`,
    },
    {
      check: "listing keys are unique within each shop",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM (SELECT "shopId", "matchKey" FROM "Listing" GROUP BY "shopId", "matchKey" HAVING COUNT(*) > 1) duplicate_listing`,
    },
    {
      check: "current source pointers are unique per shop URL and locator",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM (SELECT "shopId", "canonicalUrl", "locatorHash" FROM "ListingSource" GROUP BY "shopId", "canonicalUrl", "locatorHash" HAVING COUNT(*) > 1) duplicate_source`,
    },
    {
      check: "community report shop and product belong to the same country",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "UserReport" r JOIN "Product" p ON p."id"=r."productId" JOIN "Shop" s ON s."id"=r."shopId" WHERE r."shopId" IS NOT NULL AND p."countryId"<>s."countryId"`,
    },
    {
      check: "provider prices are finite, positive, and bounded",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "PriceRecord" WHERE NOT ("price" > 0 AND "price" <= ${MAX_PROVIDER_PRICE})`,
    },
    {
      check: "published price records are sellable only",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "PriceRecord" WHERE "inStock" <> true`,
    },
    {
      check: "out-of-stock observations do not publish a price in the same harvest",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "PriceRecord" pr JOIN "Listing" l ON l.id=pr."listingId" JOIN "ListingSource" src ON src."listingId"=l.id JOIN "ListingSourceObservation" o ON o."sourceId"=src.id WHERE o."harvestAttemptId" IS NOT NULL AND o."harvestAttemptId"=pr."harvestAttemptId" AND o."inStock"=false`,
    },
    {
      check: "current out-of-stock listings have no same-day provider price",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "PriceRecord" pr JOIN "Listing" l ON l.id=pr."listingId" WHERE l."inStock"=false AND pr."recordedAt" >= date_trunc('day', NOW())`,
    },
    {
      check: "candidate out-of-stock sources retain raw evidence",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "ListingSource" src WHERE src."candidateInStock"=false AND NOT EXISTS (SELECT 1 FROM "ListingSourceObservation" o WHERE o."sourceId"=src.id AND o."inStock"=false)`,
    },
    {
      check: "current provider candidate prices are finite, positive, and bounded",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "ListingSource" WHERE "candidatePrice" IS NOT NULL AND NOT ("candidatePrice" > 0 AND "candidatePrice" <= ${MAX_PROVIDER_PRICE})`,
    },
    {
      check: "raw provider observations retain valid prices",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "ListingSourceObservation" WHERE NOT ("price" > 0 AND "price" <= ${MAX_PROVIDER_PRICE})`,
    },
    {
      check: "synced prices retain a harvest attempt",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "PriceRecord" WHERE "source" IN ('SYNC','ARCHIVE') AND "harvestAttemptId" IS NULL`,
    },
    {
      check: "price harvest attempt belongs to listing shop",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "PriceRecord" pr JOIN "Listing" l ON l."id"=pr."listingId" JOIN "HarvestAttempt" ha ON ha."id"=pr."harvestAttemptId" WHERE l."shopId"<>ha."shopId"`,
    },
    {
      check: "raw observation harvest attempt belongs to source shop",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "ListingSourceObservation" observation JOIN "ListingSource" source ON source."id"=observation."sourceId" JOIN "HarvestAttempt" attempt ON attempt."id"=observation."harvestAttemptId" WHERE source."shopId"<>attempt."shopId"`,
    },
    {
      check: "generic product category agrees with exact product category",
      query: Prisma.sql`SELECT COUNT(*)::bigint AS count FROM "Product" product JOIN "Category" category ON category."id"=product."categoryId" JOIN "ProductIdentity" identity ON identity."id"=product."canonicalProductId" JOIN "GenericProduct" generic ON generic."id"=identity."genericProductId" WHERE category."canonicalCategoryId"<>generic."categoryIdentityId"`,
    },
  ];

  for (const item of checks) {
    const rows = await db.$queryRaw<Array<{ count: bigint }>>(item.query);
    const count = Number(rows[0]?.count ?? 0);
    if (count) violations.push({ check: item.check, count });
  }

  const counts = await Promise.all([
    db.country.count({ where: { slug: { in: [...EXPECTED_COUNTRIES] }, active: true } }),
    db.shop.count({ where: { country: { slug: { in: [...EXPECTED_COUNTRIES] } }, status: "ACTIVE" } }),
    db.productIdentity.count(),
    db.product.count(),
    db.listing.count(),
    db.priceRecord.count(),
    db.userReport.count(),
    db.listingSource.count(),
    db.listingSourceObservation.count(),
    db.genericProduct.count({ where: { active: true } }),
    db.productFeature.count(),
  ]);

  console.log(JSON.stringify({
    status: violations.length ? "FAIL" : "PASS",
    counts: {
      countries: counts[0], shops: counts[1], globalProducts: counts[2], countryProducts: counts[3],
      listings: counts[4], providerPrices: counts[5], communityReports: counts[6],
      sourcePointers: counts[7], rawObservations: counts[8], genericProducts: counts[9], productFeatures: counts[10],
    },
    checks: {
      expectedShopsPerCountry: EXPECTED_SHOPS_PER_COUNTRY,
      duplicateProducts: "country + global identity; shop + listing key; shop + source URL + locator (distinct raw shop offers are retained)",
      countryMapping: ["product/category", "listing/shop/product", "source/listing/product", "community report/shop/product"],
      providerPrice: `database-enforced 0 < price <= ${MAX_PROVIDER_PRICE}; SYNC/ARCHIVE rows require harvest provenance`,
      grouping: "generic category identity must agree with exact product category identity",
    },
    violations,
  }, null, 2));
  await db.$disconnect();
  if (violations.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
