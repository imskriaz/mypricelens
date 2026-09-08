-- PriceRecord is a daily snapshot, while PriceChangeLog stores individual
-- change events. More than one verified price change may occur in one day.
DROP INDEX IF EXISTS "PriceChangeLog_priceRecordId_key";
CREATE INDEX IF NOT EXISTS "PriceChangeLog_priceRecordId_createdAt_idx"
ON "PriceChangeLog"("priceRecordId", "createdAt");
