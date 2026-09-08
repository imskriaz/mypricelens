import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local", quiet: true });
import { PrismaClient } from "@prisma/client";
import { slugify } from "../src/lib/matching";

const db = new PrismaClient();

async function main() {
  const admin = await db.user.findFirstOrThrow({ where: { role: "SUPER_ADMIN", active: true }, select: { id: true } });
  const source = await db.listingSource.findFirstOrThrow({ where: { status: "PENDING", shop: { key: "bd-daraz" }, candidatePrice: { gt: 0 } }, orderBy: { createdAt: "asc" } });
  const category = await db.category.findFirstOrThrow({ where: { countryId: source.shopId ? (await db.shop.findUniqueOrThrow({ where: { id: source.shopId }, select: { countryId: true } })).countryId : "", status: "ACTIVE" } });
  const matchKey = slugify(`${source.candidateName ?? "provider-item"}-${source.candidateUnit ?? ""}`) || `item-${source.id.slice(-8)}`;
  const product = await db.$transaction(async (tx) => {
    const identity = await tx.productIdentity.upsert({ where: { canonicalKey: `test:${source.id}` }, create: { canonicalKey: `test:${source.id}`, canonicalName: source.candidateName ?? "Provider item", canonicalUnit: source.candidateUnit, mergeStatus: "CONFIRMED", mergeMethod: "MANUAL", reviewedById: admin.id, reviewedAt: new Date() }, update: {} });
    const created = await tx.product.create({ data: { canonicalProductId: identity.id, countryId: category.countryId, categoryId: category.id, slug: `test-${source.id.slice(-8)}`, name: source.candidateName ?? "Provider item", brand: source.candidateBrand, unit: source.candidateUnit ?? "", matchKey: `${matchKey}-${source.id.slice(-6)}`, origin: "PROVIDER", status: "ACTIVE", imageUrl: source.candidateImageUrl } });
    const listing = await tx.listing.create({ data: { productId: created.id, shopId: source.shopId, matchKey: created.matchKey, shopProductName: source.candidateName, url: source.canonicalUrl, inStock: source.candidateInStock ?? true, status: "ACTIVE" } });
    await tx.listingSource.update({ where: { id: source.id }, data: { productId: created.id, listingId: listing.id, status: "ACTIVE", decision: "CREATE_LISTING", isPrimary: true, reviewedById: admin.id, reviewedAt: new Date() } });
    return created;
  });
  const job = await db.importJob.create({ data: { shopId: source.shopId, operation: "PRICE_REFRESH", trigger: "MANUAL", priority: 100, maxAttempts: 1 } });
  const deadline = Date.now() + 90_000;
  let finalJob = job;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    finalJob = await db.importJob.findUniqueOrThrow({ where: { id: job.id } });
    if (["SUCCESS", "PARTIAL", "FAILED"].includes(finalJob.status)) break;
  }
  const records = await db.priceRecord.findMany({ where: { listing: { productId: product.id } }, select: { price: true, inStock: true, syncRunId: true, harvestAttemptId: true, recordedAt: true } });
  const attempts = await db.harvestAttempt.findMany({ where: { syncRunId: finalJob.syncRunId ?? "" }, select: { status: true, strategy: true, itemsFound: true, requestedUrl: true } });
  console.log(JSON.stringify({ shop: "bd-daraz", providerUrl: source.canonicalUrl, jobStatus: finalJob.status, records, attempts }, null, 2));
  await db.$transaction(async (tx) => {
    await tx.listingSource.update({ where: { id: source.id }, data: { productId: null, listingId: null, status: "PENDING", decision: null, isPrimary: false, reviewedById: null, reviewedAt: null } });
    await tx.product.delete({ where: { id: product.id } });
    await tx.productIdentity.delete({ where: { canonicalKey: `test:${source.id}` } });
    await tx.importJob.delete({ where: { id: job.id } }).catch(() => undefined);
  });
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => db.$disconnect());
