-- Price proofs run in their own durable importer capability lane. The unique
-- relation makes enqueueing idempotent and keeps the proof job with its
-- canonical price-change evidence row.
ALTER TABLE "ImportJob" ADD COLUMN "priceChangeLogId" TEXT;

CREATE UNIQUE INDEX "ImportJob_priceChangeLogId_key"
ON "ImportJob"("priceChangeLogId");

CREATE INDEX "ImportJob_operation_status_scheduledFor_priority_idx"
ON "ImportJob"("operation", "status", "scheduledFor", "priority");

ALTER TABLE "ImportJob"
ADD CONSTRAINT "ImportJob_priceChangeLogId_fkey"
FOREIGN KEY ("priceChangeLogId") REFERENCES "PriceChangeLog"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
