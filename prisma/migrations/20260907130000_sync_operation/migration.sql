ALTER TABLE "SyncRun" ADD COLUMN "operation" TEXT NOT NULL DEFAULT 'PRICE_REFRESH';
CREATE INDEX "SyncRun_operation_startedAt_idx" ON "SyncRun"("operation", "startedAt");
