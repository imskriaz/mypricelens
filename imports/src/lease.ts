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
  });
}
