import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { requireBenchmarkUrl } from "./config.mjs";

const db = new PrismaClient();

function expectedScale() {
  const index = process.argv.indexOf("--expect-scale");
  return index >= 0 ? Number(process.argv[index + 1]) : undefined;
}

async function main() {
  requireBenchmarkUrl();
  const current = await db.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
  assert.equal(current[0]?.name, "mypricelens_benchmark");
  const [countries, products, identities, listings, sources, prices, reports, users, posts, comments, reactions, follows, favorites, size] = await Promise.all([
    db.country.count(), db.product.count(), db.productIdentity.count(), db.listing.count(), db.listingSource.count(), db.priceRecord.count(),
    db.userReport.count(), db.user.count(), db.communityPost.count(), db.activityComment.count(), db.activityReaction.count(), db.follow.count(), db.favorite.count(),
    db.$queryRaw<Array<{ bytes: bigint }>>`SELECT pg_database_size(current_database()) AS bytes`,
  ]);
  const crossCountry = await db.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*) AS count FROM (
      SELECT "canonicalProductId" FROM "Product"
      WHERE "canonicalProductId" IS NOT NULL
      GROUP BY "canonicalProductId" HAVING COUNT(DISTINCT "countryId") >= 2
    ) matched
  `;
  const counts = { countries, products, productIdentities: identities, crossCountryMatches: Number(crossCountry[0]?.count ?? 0), listings, listingSources: sources, priceRecords: prices, userReports: reports, users, communityPosts: posts, activityComments: comments, activityReactions: reactions, follows, favorites };
  const scale = expectedScale();
  if (scale !== undefined) {
    assert.ok([1_000, 10_000, 100_000].includes(scale), "invalid expected scale");
    assert.equal(products, scale);
    assert.equal(identities, scale / 5);
    assert.equal(Number(crossCountry[0]?.count ?? 0), scale / 5);
    assert.equal(listings, scale * 3);
    assert.equal(sources, scale * 3);
    assert.equal(prices, scale * 3 * 45);
    assert.equal(reports, scale * 2);
    assert.equal(users, 100);
    assert.ok(posts >= 200);
    assert.ok(follows > 0);
  }
  console.log(JSON.stringify({ ok: true, database: "mypricelens_benchmark", counts, databaseBytes: Number(size[0]?.bytes ?? 0n) }));
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(async () => db.$disconnect());
