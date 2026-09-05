-- New providers must begin in live mode and remain disabled until their real
-- extraction mapping is configured. Simulation remains an explicit admin-only
-- test mode.
ALTER TABLE "Shop" ALTER COLUMN "adapterMode" SET DEFAULT 'live';
ALTER TABLE "Shop" ALTER COLUMN "syncEnabled" SET DEFAULT false;

-- Simulations are manual diagnostics. Scheduled execution is reserved for
-- configured live adapters.
UPDATE "Shop"
SET "syncEnabled" = false
WHERE LOWER("adapterMode") = 'simulation';

-- Historical simulation runs were previously mislabeled as provider syncs.
-- Preserve the records for auditability while making their provenance honest.
UPDATE "PriceRecord" AS price
SET "source" = 'SIMULATION'
FROM "SyncRun" AS run
WHERE price."syncRunId" = run."id"
  AND LOWER(run."mode") = 'simulation';

CREATE INDEX "PriceRecord_source_recordedAt_idx"
ON "PriceRecord"("source", "recordedAt");

CREATE INDEX "PriceRecord_syncRunId_idx"
ON "PriceRecord"("syncRunId");

ALTER TABLE "PriceRecord"
ADD CONSTRAINT "PriceRecord_syncRunId_fkey"
FOREIGN KEY ("syncRunId") REFERENCES "SyncRun"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "EmailLog"
ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "lastAttemptAt" TIMESTAMP(3),
ADD COLUMN "error" TEXT;
