import { config as loadEnv } from "dotenv";
import { PrismaClient } from "@prisma/client";

loadEnv({ path: ".env.local", quiet: true });
const db = new PrismaClient();
const shopKeys = ["bd-chaldal", "bd-daraz", "bd-meena", "bd-othoba", "bd-shwapno"] as const;

function isVerificationJob(payload: string | null): boolean {
  try { return (JSON.parse(payload ?? "{}") as { verification?: string }).verification === "bd-price-path"; }
  catch { return false; }
}

async function main() {
  const shops = await db.shop.findMany({
    where: { key: { in: [...shopKeys] } },
    select: { id: true, key: true },
  });
  if (shops.length !== shopKeys.length) throw new Error(`Expected ${shopKeys.length} Bangladesh shops, found ${shops.length}`);
  const rows = [];
  for (const key of shopKeys) {
    const shop = shops.find((entry) => entry.key === key)!;
    const candidates = await db.importJob.findMany({
      where: { shopId: shop.id, operation: "PRICE_REFRESH" },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        syncRun: {
          include: {
            harvestAttempts: { select: { status: true, strategy: true, itemsFound: true, error: true } },
            priceRecords: { select: { source: true, inStock: true } },
          },
        },
      },
    });
    const job = candidates.find((entry) => isVerificationJob(entry.payload));
    if (!job) throw new Error(`${key}: no tagged verification job found`);
    if (!job.syncRun) throw new Error(`${key}: verification job has no linked sync run`);
    if (!["SUCCESS", "PARTIAL"].includes(job.status) || !["SUCCESS", "PARTIAL"].includes(job.syncRun.status)) throw new Error(`${key}: job/run did not complete successfully (${job.status}/${job.syncRun.status})`);
    const harvested = job.syncRun.harvestAttempts.reduce((total, attempt) => total + attempt.itemsFound, 0);
    if (harvested < 1) throw new Error(`${key}: no real provider item was harvested`);
    if (!job.syncRun.priceRecords.length || job.syncRun.priceRecords.some((record) => record.source !== "SYNC")) throw new Error(`${key}: persisted records are missing or do not use SYNC provenance`);
    rows.push({
      shop: key,
      jobStatus: job.status,
      runStatus: job.syncRun.status,
      harvested,
      persisted: job.syncRun.priceRecords.length,
      strategies: [...new Set(job.syncRun.harvestAttempts.map((attempt) => attempt.strategy))],
      inStock: job.syncRun.priceRecords.filter((record) => record.inStock).length,
      outOfStock: job.syncRun.priceRecords.filter((record) => !record.inStock).length,
      errors: job.syncRun.errorsCount,
    });
  }
  console.log(JSON.stringify({ ok: true, shops: rows }, null, 2));
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => db.$disconnect());
