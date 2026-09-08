CREATE TABLE "ImportJob" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "trigger" TEXT NOT NULL DEFAULT 'MANUAL',
  "operation" TEXT NOT NULL DEFAULT 'PRICE_REFRESH',
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "priority" INTEGER NOT NULL DEFAULT 50,
  "scheduledFor" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 3,
  "lockedAt" TIMESTAMP(3),
  "lockedBy" TEXT,
  "heartbeatAt" TIMESTAMP(3),
  "syncRunId" TEXT,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ImportJob_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ImportJob_syncRunId_key" ON "ImportJob"("syncRunId");
CREATE INDEX "ImportJob_status_scheduledFor_priority_idx" ON "ImportJob"("status", "scheduledFor", "priority");
CREATE INDEX "ImportJob_shopId_operation_status_createdAt_idx" ON "ImportJob"("shopId", "operation", "status", "createdAt");
CREATE INDEX "ImportJob_lockedBy_heartbeatAt_idx" ON "ImportJob"("lockedBy", "heartbeatAt");
CREATE UNIQUE INDEX "ImportJob_one_active_per_shop_operation" ON "ImportJob"("shopId", "operation") WHERE "status" IN ('QUEUED', 'RUNNING');
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_syncRunId_fkey" FOREIGN KEY ("syncRunId") REFERENCES "SyncRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
