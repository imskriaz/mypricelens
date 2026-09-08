CREATE TABLE "ImportWorker" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "hostname" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ONLINE',
  "capabilities" TEXT NOT NULL DEFAULT '[]',
  "maxConcurrency" INTEGER NOT NULL DEFAULT 1,
  "dashboardUrl" TEXT,
  "lastHeartbeatAt" TIMESTAMP(3) NOT NULL,
  "lastJobAt" TIMESTAMP(3),
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "stoppedAt" TIMESTAMP(3),
  "lastError" TEXT,
  "metadata" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ImportWorker_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Shop" ADD COLUMN "importWorkerId" TEXT;
ALTER TABLE "ImportJob" ADD COLUMN "assignedWorkerId" TEXT;
ALTER TABLE "ImportJob" ADD COLUMN "result" TEXT;
ALTER TABLE "PriceChangeLog" ADD COLUMN "screenshotPath" TEXT;
ALTER TABLE "PriceChangeLog" ADD COLUMN "screenshotWorkerId" TEXT;
ALTER TABLE "PriceChangeLog" ADD COLUMN "archiveAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PriceChangeLog" ADD COLUMN "archiveNextAttemptAt" TIMESTAMP(3);
ALTER TABLE "PriceChangeLog" ADD COLUMN "archiveLastAttemptAt" TIMESTAMP(3);
ALTER TABLE "Shop" ADD CONSTRAINT "Shop_importWorkerId_fkey" FOREIGN KEY ("importWorkerId") REFERENCES "ImportWorker"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_assignedWorkerId_fkey" FOREIGN KEY ("assignedWorkerId") REFERENCES "ImportWorker"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PriceChangeLog" ADD CONSTRAINT "PriceChangeLog_screenshotWorkerId_fkey" FOREIGN KEY ("screenshotWorkerId") REFERENCES "ImportWorker"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Shop_importWorkerId_status_idx" ON "Shop"("importWorkerId", "status");
CREATE INDEX "ImportJob_assignedWorkerId_status_idx" ON "ImportJob"("assignedWorkerId", "status");
CREATE INDEX "ImportWorker_status_lastHeartbeatAt_idx" ON "ImportWorker"("status", "lastHeartbeatAt");
CREATE INDEX "PriceChangeLog_screenshotWorkerId_idx" ON "PriceChangeLog"("screenshotWorkerId");
DROP INDEX "PriceChangeLog_proofStatus_createdAt_idx";
CREATE INDEX "PriceChangeLog_proofStatus_archiveNextAttemptAt_createdAt_idx" ON "PriceChangeLog"("proofStatus", "archiveNextAttemptAt", "createdAt");
