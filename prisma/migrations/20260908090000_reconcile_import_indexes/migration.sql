-- Reconcile constraints and indexes introduced during the importer split so
-- existing and freshly migrated PostgreSQL databases have the same shape.
ALTER TABLE "ProductIdentity"
ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;

DROP INDEX IF EXISTS "PriceChangeLog_priceRecordId_createdAt_idx";
CREATE UNIQUE INDEX IF NOT EXISTS "PriceChangeLog_priceRecordId_key"
ON "PriceChangeLog"("priceRecordId");

CREATE INDEX IF NOT EXISTS "Category_canonicalCategoryId_status_idx"
ON "Category"("canonicalCategoryId", "status");
CREATE INDEX IF NOT EXISTS "CommunityPost_countryId_kind_createdAt_idx"
ON "CommunityPost"("countryId", "kind", "createdAt");
CREATE INDEX IF NOT EXISTS "ImportJob_shopId_status_heartbeatAt_idx"
ON "ImportJob"("shopId", "status", "heartbeatAt");
CREATE INDEX IF NOT EXISTS "ListingSource_candidateCategoryId_idx"
ON "ListingSource"("candidateCategoryId");
CREATE INDEX IF NOT EXISTS "PriceChangeLog_driveFileId_idx"
ON "PriceChangeLog"("driveFileId");
