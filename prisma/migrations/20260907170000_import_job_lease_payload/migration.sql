ALTER TABLE "ImportJob" ADD COLUMN "leaseToken" TEXT;
ALTER TABLE "ImportJob" ADD COLUMN "payload" TEXT;
CREATE INDEX "ImportJob_shopId_status_heartbeatAt_idx" ON "ImportJob"("shopId", "status", "heartbeatAt");
