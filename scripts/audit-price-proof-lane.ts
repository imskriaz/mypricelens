import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { benchmarkUrl, readProjectDatabaseUrl, requireBenchmarkUrl } from "./benchmark/config.mjs";

async function main() {
  process.env.DATABASE_URL = benchmarkUrl(readProjectDatabaseUrl()).toString();
  requireBenchmarkUrl();

  const { db } = await import("../imports/src/db");
  const {
    claimImportJob,
    completeImportJob,
    recoverPendingPriceProofJobs,
    rescheduleImportJob,
  } = await import("../imports/src/queue");
  const { processPriceProofJob } = await import("../imports/src/price-proof");

  const suffix = randomUUID();
  const workerId = `proof-audit-${suffix}`;
  let changeId: string | null = null;
  let currentPriceId: string | null = null;
  let previousPriceId: string | null = null;

  try {
  const marker = await db.siteConfig.findUnique({ where: { key: "benchmark.fixture" } });
  assert(marker, "proof-lane audit requires the disposable benchmark fixture");
  const listing = await db.listing.findFirstOrThrow({
    where: { status: "ACTIVE", url: { not: null } },
    include: { shop: true },
  });
  const now = new Date();
  previousPriceId = `proof-audit-previous-${suffix}`;
  currentPriceId = `proof-audit-current-${suffix}`;
  const previous = await db.priceRecord.create({
    data: { id: previousPriceId, listingId: listing.id, price: 101, inStock: true, recordedAt: new Date(now.getTime() + 1_000), source: "SYNC" },
  });
  const current = await db.priceRecord.create({
    data: { id: currentPriceId, listingId: listing.id, price: 99, inStock: true, recordedAt: new Date(now.getTime() + 2_000), source: "SYNC" },
  });
  const change = await db.priceChangeLog.create({
    data: {
      id: `proof-audit-change-${suffix}`,
      shopId: listing.shopId,
      listingId: listing.id,
      priceRecordId: current.id,
      previousPriceRecordId: previous.id,
      oldPrice: previous.price,
      newPrice: current.price,
      oldInStock: true,
      newInStock: true,
      productUrl: listing.url!,
      evidenceExcerpt: "proof lane audit",
      proofStatus: "PENDING",
    },
  });
  changeId = change.id;

  assert.equal(await recoverPendingPriceProofJobs(), 1, "pending proof was not recovered exactly once");
  assert.equal(await recoverPendingPriceProofJobs(), 0, "proof recovery was not idempotent");
  const recovered = await db.importJob.findUniqueOrThrow({ where: { priceChangeLogId: change.id } });
  assert.equal(recovered.operation, "PRICE_PROOF");

  await db.importWorker.create({
    data: {
      id: workerId,
      name: "Proof lane audit",
      hostname: "loopback",
      version: "audit",
      capabilities: '["PRICE_PROOF"]',
      lastHeartbeatAt: now,
    },
  });
  await db.importJob.update({
    where: { id: recovered.id },
    data: { priority: 1_000_000, assignedWorkerId: workerId },
  });
  const firstClaim = await claimImportJob(workerId, ["PRICE_PROOF"]);
  assert.equal(firstClaim?.id, recovered.id);
  await assert.rejects(
    () => rescheduleImportJob({ ...firstClaim!, leaseToken: "wrong-token" }, workerId, now),
    /lease was lost/,
  );
  assert.equal((await db.importJob.findUniqueOrThrow({ where: { id: recovered.id } })).status, "RUNNING");

  await rescheduleImportJob(firstClaim!, workerId, new Date(now.getTime() + 60_000), { status: "ARCHIVE_PENDING" });
  const queued = await db.importJob.findUniqueOrThrow({ where: { id: recovered.id } });
  assert.equal(queued.status, "QUEUED");
  assert.equal(queued.lockedBy, null);
  await db.importJob.update({ where: { id: recovered.id }, data: { scheduledFor: new Date(0) } });

  const secondClaim = await claimImportJob(workerId, ["PRICE_PROOF"]);
  assert.equal(secondClaim?.id, recovered.id);
  await db.priceChangeLog.update({
    where: { id: change.id },
    data: { proofStatus: "ARCHIVED", archiveUrl: "https://web.archive.org/audit" },
  });
  const outcome = await processPriceProofJob(change.id, {
    jobId: secondClaim!.id,
    workerId,
    leaseToken: secondClaim!.leaseToken,
  });
  assert.equal(outcome.status, "ARCHIVED");
  assert.equal(outcome.retryAt, null);
  await completeImportJob(secondClaim!, workerId, { status: "SUCCESS", runId: "", output: outcome, marketChanged: false }, false);
  assert.equal((await db.importJob.findUniqueOrThrow({ where: { id: recovered.id } })).status, "SUCCESS");

  await db.priceChangeLog.delete({ where: { id: change.id } });
  changeId = null;
  assert.equal(await db.importJob.count({ where: { id: recovered.id } }), 0, "proof job did not cascade with its evidence row");
  console.log("Price proof lane audit passed: recovery is idempotent, claims and retries are lease-fenced, completed proofs short-circuit network/browser work, and proof jobs cascade with evidence.");
  } finally {
    if (changeId) await db.priceChangeLog.deleteMany({ where: { id: changeId } });
    if (currentPriceId || previousPriceId) await db.priceRecord.deleteMany({ where: { id: { in: [currentPriceId, previousPriceId].filter((id): id is string => Boolean(id)) } } });
    await db.importWorker.deleteMany({ where: { id: workerId } });
    await db.$disconnect();
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
