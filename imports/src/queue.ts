import { Prisma, type ImportJob } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { db } from "./db";

export async function registerWorker(input: { id: string; name: string; hostname: string; version: string; capabilities: string[]; maxConcurrency: number; dashboardUrl?: string | null }) {
  return db.importWorker.upsert({
    where: { id: input.id },
    create: { id: input.id, name: input.name, hostname: input.hostname, version: input.version, capabilities: JSON.stringify(input.capabilities), maxConcurrency: input.maxConcurrency, dashboardUrl: input.dashboardUrl ?? null, status: "ONLINE", lastHeartbeatAt: new Date(), stoppedAt: null, lastError: null },
    update: { name: input.name, hostname: input.hostname, version: input.version, capabilities: JSON.stringify(input.capabilities), maxConcurrency: input.maxConcurrency, dashboardUrl: input.dashboardUrl ?? null, status: "ONLINE", lastHeartbeatAt: new Date(), stoppedAt: null, lastError: null },
  });
}

export async function heartbeatWorker(id: string, lastError?: string | null) {
  await db.importWorker.update({ where: { id }, data: { status: lastError ? "ERROR" : "ONLINE", lastHeartbeatAt: new Date(), lastError: lastError ?? null } });
}

export async function stopWorker(id: string) {
  await db.importWorker.update({ where: { id }, data: { status: "OFFLINE", stoppedAt: new Date(), lastHeartbeatAt: new Date() } }).catch(() => undefined);
}

export type ClaimedImportJob = Pick<ImportJob, "id" | "shopId" | "trigger" | "operation" | "payload" | "attempts" | "maxAttempts" | "assignedWorkerId" | "priceChangeLogId"> & { leaseToken: string };

const MAX_PROOF_ATTEMPTS = 6;
const PROOF_RECOVERY_BATCH = 100;

/**
 * Backfill durable jobs for legacy or interrupted proof rows. New price
 * changes create their job in the same transaction, so this path is recovery,
 * not the normal enqueue path. The unique relation makes concurrent worker
 * maintenance idempotent.
 */
export async function recoverPendingPriceProofJobs(): Promise<number> {
  const now = new Date();
  const stale = new Date(now.getTime() - 10 * 60_000);
  const candidates = await db.priceChangeLog.findMany({
    where: {
      proofJob: null,
      archiveAttempts: { lt: MAX_PROOF_ATTEMPTS },
      OR: [
        { proofStatus: "PENDING" },
        { proofStatus: { in: ["ARCHIVE_PENDING", "FAILED"] }, archiveNextAttemptAt: null },
        { proofStatus: { in: ["ARCHIVE_PENDING", "FAILED"] }, archiveNextAttemptAt: { lte: now } },
        { proofStatus: "PROCESSING", updatedAt: { lt: stale } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: PROOF_RECOVERY_BATCH,
    select: { id: true, shopId: true, archiveNextAttemptAt: true },
  });
  if (!candidates.length) return 0;
  const result = await db.importJob.createMany({
    data: candidates.map((proof) => ({
      id: randomUUID(),
      shopId: proof.shopId,
      priceChangeLogId: proof.id,
      trigger: "SCHEDULED",
      operation: "PRICE_PROOF",
      priority: 35,
      maxAttempts: MAX_PROOF_ATTEMPTS,
      scheduledFor: proof.archiveNextAttemptAt && proof.archiveNextAttemptAt > now ? proof.archiveNextAttemptAt : now,
      payload: JSON.stringify({ priceChangeLogId: proof.id, recovered: true }),
    })),
    skipDuplicates: true,
  });
  return result.count;
}

/** Recover stale leases independently of the hot queue-claim path. */
export async function maintainImportQueue(): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`
      UPDATE "SyncRun" AS run
      SET "status"='FAILED', "finishedAt"=COALESCE(run."finishedAt", (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')),
          "durationMs"=GREATEST(run."durationMs", (EXTRACT(EPOCH FROM ((CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - run."startedAt")) * 1000)::integer),
          "errorsCount"=GREATEST(run."errorsCount", 1), "message"='Worker lease expired before the import completed'
      FROM "ImportJob" AS job
      WHERE job."syncRunId"=run."id" AND job."status"='RUNNING'
        AND job."heartbeatAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '5 minutes'
        AND run."status"='RUNNING'
    `);
    await tx.$executeRaw(Prisma.sql`
      UPDATE "ImportJob"
      SET "status"='FAILED', "finishedAt"=(CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), "lockedBy"=NULL,
          "leaseToken"=NULL, "error"=COALESCE("error", 'Worker lease expired after final attempt'),
          "updatedAt"=(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
      WHERE "status"='RUNNING' AND "heartbeatAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '5 minutes'
        AND "attempts">="maxAttempts"
    `);
    // A retry gets a new SyncRun. The expired run was closed above, so release
    // the one-to-one job link before the next worker creates its run.
    await tx.$executeRaw(Prisma.sql`
      UPDATE "ImportJob" SET "syncRunId"=NULL
      WHERE "status"='RUNNING' AND "heartbeatAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '5 minutes'
        AND "attempts"<"maxAttempts"
    `);
    await tx.$executeRaw(Prisma.sql`
      UPDATE "ImportWorker" SET "status"='OFFLINE', "stoppedAt"=COALESCE("stoppedAt", (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'))
      WHERE "status" IN ('ONLINE','DRAINING')
        AND "lastHeartbeatAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '90 seconds'
    `);
  }, { maxWait: 10_000, timeout: 20_000 });
  await recoverPendingPriceProofJobs();
}

export async function claimImportJob(workerId: string, capabilities: string[] = ["PRICE_REFRESH", "CATALOG_DISCOVERY", "PARTNER_PRICE_PUSH", "PRICE_PROOF"]): Promise<ClaimedImportJob | null> {
  const token = randomUUID();
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<ClaimedImportJob[]>(Prisma.sql`
    WITH candidate AS (
      SELECT j."id" FROM "ImportJob" j
      JOIN "Shop" shop_lock ON shop_lock."id"=j."shopId"
      WHERE ((j."status"='QUEUED' AND j."scheduledFor" <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')) OR (j."status"='RUNNING' AND j."heartbeatAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '5 minutes'))
        AND j."attempts" < j."maxAttempts" AND j."operation" = ANY(${capabilities}::text[])
        -- A shop may be pinned to a worker for locality, but a dead/stale
        -- worker must not strand the queue. Permit a healthy replacement to
        -- claim the job once the assigned worker has stopped heartbeating.
        AND (
          j."assignedWorkerId" IS NULL
          OR j."assignedWorkerId" = ${workerId}
          OR EXISTS (
            SELECT 1 FROM "ImportWorker" w
            WHERE w."id" = j."assignedWorkerId"
              AND (w."status" NOT IN ('ONLINE', 'DRAINING')
                OR w."lastHeartbeatAt" < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '90 seconds')
          )
        )
        AND NOT EXISTS (SELECT 1 FROM "ImportJob" a WHERE a."shopId"=j."shopId" AND a."id"<>j."id" AND a."status"='RUNNING' AND a."heartbeatAt" >= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - INTERVAL '5 minutes')
      ORDER BY j."priority" DESC, j."scheduledFor" ASC, j."createdAt" ASC
      FOR UPDATE OF j, shop_lock SKIP LOCKED LIMIT 1
    )
    UPDATE "ImportJob" j SET "status"='RUNNING', "lockedBy"=${workerId}, "lockedAt"=(CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), "heartbeatAt"=(CURRENT_TIMESTAMP AT TIME ZONE 'UTC'), "leaseToken"=${token}, "startedAt"=COALESCE(j."startedAt", (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')), "attempts"=j."attempts"+1, "updatedAt"=(CURRENT_TIMESTAMP AT TIME ZONE 'UTC') FROM candidate WHERE j."id"=candidate."id" RETURNING j."id",j."shopId",j."trigger",j."operation",j."payload",j."attempts",j."maxAttempts",j."assignedWorkerId",j."priceChangeLogId",j."leaseToken"`);
    if (rows[0]) await tx.importWorker.update({ where: { id: workerId }, data: { lastJobAt: new Date(), status: "ONLINE", lastHeartbeatAt: new Date() } });
    return rows[0] ?? null;
  }, { maxWait: 10_000, timeout: 20_000 });
}

export async function rescheduleImportJob(job: ClaimedImportJob, workerId: string, scheduledFor: Date, output?: unknown): Promise<void> {
  const updated = await db.importJob.updateMany({
    where: { id: job.id, status: "RUNNING", lockedBy: workerId, leaseToken: job.leaseToken },
    data: {
      status: "QUEUED",
      scheduledFor,
      result: output === undefined ? null : JSON.stringify(output).slice(0, 500_000),
      lockedBy: null,
      leaseToken: null,
      lockedAt: null,
      heartbeatAt: null,
      error: null,
      finishedAt: null,
    },
  });
  if (updated.count !== 1) throw new Error("Import job lease was lost before rescheduling");
}

export async function heartbeatImportJob(jobId: string, workerId: string, leaseToken: string) {
  const result = await db.importJob.updateMany({ where: { id: jobId, status: "RUNNING", lockedBy: workerId, leaseToken }, data: { heartbeatAt: new Date() } });
  if (result.count !== 1) throw new Error("Import job lease was lost");
}

export async function completeImportJob(job: ClaimedImportJob, workerId: string, result: { status: string; runId: string; output?: unknown; marketChanged?: boolean }, continuation: boolean) {
  return db.$transaction(async (tx) => {
    const updated = await tx.importJob.updateMany({ where: { id: job.id, status: "RUNNING", lockedBy: workerId, leaseToken: job.leaseToken }, data: { status: result.status, syncRunId: result.runId || null, result: result.output === undefined ? null : JSON.stringify(result.output).slice(0, 500_000), finishedAt: new Date(), heartbeatAt: new Date(), lockedBy: null, leaseToken: null, error: null } });
    if (updated.count !== 1) throw new Error("Import job lease was lost before completion");
    const marketOperation = ["PRICE_REFRESH", "CATALOG_DISCOVERY", "PARTNER_PRICE_PUSH", "IMAGE_AUDIT", "FX_REFRESH"].includes(job.operation);
    if (marketOperation && result.marketChanged !== false) {
      await tx.siteConfig.upsert({
        where: { key: "runtime.importRevision" },
        create: { key: "runtime.importRevision", value: `${Date.now()}-${job.id}`, type: "string", category: "sync", label: "Importer data revision", hint: "Internal cache fence advanced by standalone import workers." },
        update: { value: `${Date.now()}-${job.id}` },
      });
    }
    if (!continuation) return null;
    return tx.importJob.create({ data: { shopId: job.shopId, trigger: job.trigger, operation: job.operation, priority: 50, maxAttempts: job.maxAttempts, assignedWorkerId: job.assignedWorkerId ?? null, payload: job.payload, scheduledFor: new Date() } });
  }, { maxWait: 10_000, timeout: 20_000 });
}

export async function failImportJob(job: ClaimedImportJob, workerId: string, error: unknown) {
  const message = (error instanceof Error ? error.message : "Import worker failed").slice(0, 2_000);
  const retry = job.attempts < job.maxAttempts;
  const shop = await db.shop.findUnique({ where: { id: job.shopId }, select: { scheduleBackoffMinutes: true } });
  const delay = Math.min(24 * 60, Math.max(1, shop?.scheduleBackoffMinutes ?? 5) * 2 ** Math.max(0, job.attempts - 1));
  await db.$transaction(async (tx) => {
    const current = await tx.importJob.findFirst({ where: { id: job.id, status: "RUNNING", lockedBy: workerId, leaseToken: job.leaseToken }, select: { syncRunId: true } });
    if (!current) throw new Error("Import job lease was lost before failure handling");
    if (current.syncRunId) {
      await tx.syncRun.updateMany({ where: { id: current.syncRunId, status: "RUNNING" }, data: { status: "FAILED", finishedAt: new Date(), errorsCount: 1, message } });
    }
    const updated = await tx.importJob.updateMany({ where: { id: job.id, status: "RUNNING", lockedBy: workerId, leaseToken: job.leaseToken }, data: retry ? { status: "QUEUED", scheduledFor: new Date(Date.now() + delay * 60_000), lockedBy: null, leaseToken: null, lockedAt: null, heartbeatAt: null, syncRunId: null, error: message } : { status: "FAILED", finishedAt: new Date(), heartbeatAt: new Date(), lockedBy: null, leaseToken: null, error: message } });
    if (updated.count !== 1) throw new Error("Import job lease was lost before failure handling");
  }, { maxWait: 10_000, timeout: 20_000 });
}
