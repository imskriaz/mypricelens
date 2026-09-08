/**
 * One-time cleanup for the historical demo baseline.
 *
 * Dry-run is the default. Only unmistakable demo markers and retired,
 * completely unreferenced importer rows are eligible for deletion.
 */
import { config as loadEnv } from "dotenv";
import { PrismaClient } from "@prisma/client";

loadEnv({ path: ".env.local", quiet: true });
const db = new PrismaClient();
const apply = process.argv.includes("--apply");
const retiredShopKeys = [
  "shop-dmart-ready-india", "shop-starquik-india", "shop-freshtohome-india",
  "shop-kathmandu-organics-nepal", "shop-thulo-nepal", "shop-carrefour-pakistan",
  "shop-grocerapp-pakistan", "shop-bazaar-pakistan", "shop-daraz-srilanka",
  "shop-spar-srilanka",
];
const retiredDefinitionKeys = retiredShopKeys.map((key) => key.slice(5));

async function main() {
  const [ads, emailLogs, retiredShops, disposableUsers] = await Promise.all([
    db.ad.findMany({
      where: { OR: [{ contactEmail: { endsWith: "@example.com" } }, { contactEmail: { endsWith: ".example.com" } }, { body: { contains: "Seed fixture" } }] },
      select: { id: true, title: true },
    }),
    db.emailLog.findMany({
      where: { OR: [{ status: "SEEDED" }, { toEmail: { endsWith: "@example.com" } }] },
      select: { id: true, toEmail: true },
    }),
    db.shop.findMany({
      where: {
        key: { in: retiredShopKeys }, listings: { none: {} }, listingSources: { none: {} },
        importJobs: { none: {} }, syncRuns: { none: {} }, harvestAttempts: { none: {} },
      },
      select: { id: true, key: true },
    }),
    db.user.findMany({
      where: {
        OR: [
          { email: "admin@domain.com" },
          { email: { startsWith: "provenance-audit-", endsWith: "@example.invalid" } },
        ],
        reports: { none: {} }, listedProducts: { none: {} }, submissions: { none: {} },
        sessions: { none: {} }, comments: { none: {} }, feedback: { none: {} },
        adminCountries: { none: {} }, contentReports: { none: {} }, favorites: { none: {} },
        notifications: { none: {} }, ownedShops: { none: {} }, shopClaims: { none: {} },
        offers: { none: {} }, bids: { none: {} }, tickets: { none: {} },
        submittedProviders: { none: {} }, claimedProviders: { none: {} },
        listingSourcesSubmitted: { none: {} }, listingSourcesReviewed: { none: {} },
        apiKeys: { none: {} }, costEntries: { none: {} }, followers: { none: {} },
        following: { none: {} }, servicesOwned: { none: {} }, serviceRequests: { none: {} },
        serviceMessages: { none: {} }, exchangeOrdersAsProducer: { none: {} },
        exchangeOrdersAsBuyer: { none: {} }, communityPosts: { none: {} },
        activityComments: { none: {} }, activityReactions: { none: {} },
        offerConversationsAsBuyer: { none: {} }, offerMessages: { none: {} },
      },
      select: { id: true, email: true },
    }),
  ]);
  const report = { mode: apply ? "apply" : "dry-run", demoAds: ads.length, demoEmailLogs: emailLogs.length, retiredUnreferencedShops: retiredShops.length, disposableUnreferencedUsers: disposableUsers.length };
  if (apply) {
    await db.$transaction(async (tx) => {
      await tx.ad.deleteMany({ where: { id: { in: ads.map(({ id }) => id) } } });
      await tx.emailLog.deleteMany({ where: { id: { in: emailLogs.map(({ id }) => id) } } });
      await tx.user.deleteMany({ where: { id: { in: disposableUsers.map(({ id }) => id) } } });
      await tx.shop.deleteMany({ where: { id: { in: retiredShops.map(({ id }) => id) } } });
      await tx.harvestDefinition.deleteMany({ where: { key: { in: retiredDefinitionKeys }, shops: { none: {} } } });
    });
  }
  console.log(JSON.stringify(report));
  if (!apply) console.log("No rows were removed. Re-run with --apply after reviewing the counts.");
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => db.$disconnect());
