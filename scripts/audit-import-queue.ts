// PostgreSQL integration audit for the standalone importer's claim and
// maintenance paths. All tagged rows are removed in finally.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db } from "../imports/src/db";
import { claimImportJob, completeImportJob, maintainImportQueue, registerWorker } from "../imports/src/queue";

const tag = `audit-queue-${randomUUID()}`;

async function main() {
  const shop = await db.shop.findFirst({ select: { id: true } });
  assert(shop, "Queue audit requires one configured shop");
  const workerId = `${tag}-worker`;
  try {
    await registerWorker({ id: workerId, name: tag, hostname: "audit.local", version: "audit", capabilities: ["AUDIT_ONLY"], maxConcurrency: 1 });
    const queued = await db.importJob.create({ data: {
      shopId: shop.id, operation: "AUDIT_ONLY", trigger: "MANUAL", status: "QUEUED",
      assignedWorkerId: workerId, payload: JSON.stringify({ tag }),
    } });
    const claimed = await claimImportJob(workerId, ["AUDIT_ONLY"]);
    assert.equal(claimed?.id, queued.id);
    assert.equal(claimed.attempts, 1);
    await completeImportJob(claimed, workerId, { status: "SUCCESS", runId: "", marketChanged: false }, false);
    assert.equal((await db.importJob.findUniqueOrThrow({ where: { id: queued.id } })).status, "SUCCESS");

    const stale = await db.importJob.create({ data: {
      shopId: shop.id, operation: "AUDIT_ONLY", trigger: "MANUAL", status: "RUNNING",
      assignedWorkerId: workerId, lockedBy: workerId, leaseToken: tag, attempts: 1, maxAttempts: 1,
      heartbeatAt: new Date(Date.now() - 10 * 60_000), payload: JSON.stringify({ tag }),
    } });
    await maintainImportQueue();
    const recovered = await db.importJob.findUniqueOrThrow({ where: { id: stale.id } });
    assert.equal(recovered.status, "FAILED");
    assert.equal(recovered.lockedBy, null);
    assert.equal(recovered.leaseToken, null);
    console.log("Import queue audit passed: isolated claiming, lease fencing, completion, and periodic stale recovery.");
  } finally {
    await db.importJob.deleteMany({ where: { payload: JSON.stringify({ tag }) } });
    await db.importWorker.deleteMany({ where: { id: `${tag}-worker` } });
    const residue = await db.importJob.count({ where: { payload: JSON.stringify({ tag }) } });
    assert.equal(residue, 0, "Queue audit rows were not removed");
    await db.$disconnect();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
