import { Prisma } from "@prisma/client";
import { db } from "./db";

export type ImportLease = { jobId: string; workerId: string; leaseToken: string };

export async function assertImportLease(tx: Prisma.TransactionClient, lease?: ImportLease): Promise<void> {
  if (!lease) return;
  const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT "id" FROM "ImportJob"
    WHERE "id"=${lease.jobId} AND "status"='RUNNING'
      AND "lockedBy"=${lease.workerId} AND "leaseToken"=${lease.leaseToken}
    FOR UPDATE
  `);
  if (rows.length !== 1) throw new Error("Import job lease was lost; refusing stale writes");
}

export async function withImportLease<T>(lease: ImportLease | undefined, operation: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await assertImportLease(tx, lease);
    return operation(tx);
  }, {
    // Catalog batches deliberately fence every write against the durable job
    // lease. Concurrent workers can briefly queue on those row locks, and the
    // Prisma default five-second interactive timeout is too short for a busy
    // local/import database even though the individual write is healthy.
    maxWait: 10_000,
    timeout: 20_000,
  });
}
