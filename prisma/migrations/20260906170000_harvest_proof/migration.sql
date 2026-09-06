ALTER TABLE "PriceRecord"
ADD COLUMN "harvestAttemptId" TEXT;

ALTER TABLE "Shop"
ADD COLUMN "scheduleTimezone" TEXT NOT NULL DEFAULT 'Asia/Dhaka',
ADD COLUMN "scheduleWindowStart" TEXT NOT NULL DEFAULT '00:00',
ADD COLUMN "scheduleWindowEnd" TEXT NOT NULL DEFAULT '23:59',
ADD COLUMN "scheduleJitterMinutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN "scheduleMaxRetries" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN "scheduleRetryCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "scheduleBackoffMinutes" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN "schedulePriority" INTEGER NOT NULL DEFAULT 50,
ADD COLUMN "scheduleProofLimit" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN "scheduleMaxItems" INTEGER NOT NULL DEFAULT 80,
ADD COLUMN "nextSyncAt" TIMESTAMP(3);

ALTER TABLE "UserReport"
ADD COLUMN "sourceUrl" TEXT;

CREATE TABLE "ListingSource" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "listingId" TEXT,
    "productId" TEXT,
    "url" TEXT NOT NULL,
    "canonicalUrl" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'DETAIL_PAGE',
    "locatorType" TEXT,
    "itemLocator" TEXT,
    "locatorHash" TEXT NOT NULL DEFAULT '',
    "fieldMap" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "origin" TEXT NOT NULL DEFAULT 'DISCOVERED',
    "decision" TEXT,
    "candidateName" TEXT,
    "candidateUnit" TEXT,
    "candidateBrand" TEXT,
    "candidateImageUrl" TEXT,
    "candidatePrice" DOUBLE PRECISION,
    "candidateInStock" BOOLEAN,
    "submittedById" TEXT,
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastFetchedAt" TIMESTAMP(3),
    "lastFetchStatus" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ListingSource_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "HarvestAttempt" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "syncRunId" TEXT,
    "strategy" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "challengeType" TEXT,
    "requestedUrl" TEXT NOT NULL,
    "finalUrl" TEXT,
    "httpStatus" INTEGER,
    "itemsFound" INTEGER NOT NULL DEFAULT 0,
    "responseHash" TEXT,
    "adapterVersion" TEXT NOT NULL DEFAULT '1',
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "metadata" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "HarvestAttempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PriceChangeLog" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "priceRecordId" TEXT NOT NULL,
    "previousPriceRecordId" TEXT,
    "harvestAttemptId" TEXT,
    "oldPrice" DOUBLE PRECISION NOT NULL,
    "newPrice" DOUBLE PRECISION NOT NULL,
    "oldInStock" BOOLEAN NOT NULL,
    "newInStock" BOOLEAN NOT NULL,
    "productUrl" TEXT NOT NULL,
    "sourceKind" TEXT NOT NULL DEFAULT 'DETAIL_PAGE',
    "locatorType" TEXT,
    "itemLocator" TEXT,
    "evidenceExcerpt" TEXT,
    "evidenceSha256" TEXT,
    "screenshot" BYTEA,
    "screenshotMimeType" TEXT,
    "screenshotSha256" TEXT,
    "proofStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "archiveJobId" TEXT,
    "archiveUrl" TEXT,
    "archiveError" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PriceChangeLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "HarvestAttempt_shopId_startedAt_idx" ON "HarvestAttempt"("shopId", "startedAt");
CREATE INDEX "HarvestAttempt_syncRunId_idx" ON "HarvestAttempt"("syncRunId");
CREATE INDEX "HarvestAttempt_status_startedAt_idx" ON "HarvestAttempt"("status", "startedAt");
CREATE INDEX "PriceChangeLog_shopId_createdAt_idx" ON "PriceChangeLog"("shopId", "createdAt");
CREATE INDEX "PriceChangeLog_listingId_createdAt_idx" ON "PriceChangeLog"("listingId", "createdAt");
CREATE INDEX "PriceChangeLog_priceRecordId_createdAt_idx" ON "PriceChangeLog"("priceRecordId", "createdAt");
CREATE INDEX "PriceChangeLog_proofStatus_createdAt_idx" ON "PriceChangeLog"("proofStatus", "createdAt");
CREATE INDEX "PriceChangeLog_harvestAttemptId_idx" ON "PriceChangeLog"("harvestAttemptId");
CREATE INDEX "PriceRecord_harvestAttemptId_idx" ON "PriceRecord"("harvestAttemptId");
CREATE INDEX "Shop_syncEnabled_nextSyncAt_schedulePriority_idx" ON "Shop"("syncEnabled", "nextSyncAt", "schedulePriority");
CREATE UNIQUE INDEX "ListingSource_shopId_url_locatorHash_key" ON "ListingSource"("shopId", "url", "locatorHash");
CREATE UNIQUE INDEX "ListingSource_sourceKey_key" ON "ListingSource"("sourceKey");
CREATE INDEX "ListingSource_shopId_status_kind_idx" ON "ListingSource"("shopId", "status", "kind");
CREATE INDEX "ListingSource_listingId_status_idx" ON "ListingSource"("listingId", "status");
CREATE INDEX "ListingSource_productId_status_idx" ON "ListingSource"("productId", "status");
CREATE INDEX "ListingSource_status_createdAt_idx" ON "ListingSource"("status", "createdAt");
CREATE INDEX "ListingSource_submittedById_createdAt_idx" ON "ListingSource"("submittedById", "createdAt");

ALTER TABLE "PriceRecord" ADD CONSTRAINT "PriceRecord_harvestAttemptId_fkey"
FOREIGN KEY ("harvestAttemptId") REFERENCES "HarvestAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HarvestAttempt" ADD CONSTRAINT "HarvestAttempt_shopId_fkey"
FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HarvestAttempt" ADD CONSTRAINT "HarvestAttempt_syncRunId_fkey"
FOREIGN KEY ("syncRunId") REFERENCES "SyncRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PriceChangeLog" ADD CONSTRAINT "PriceChangeLog_shopId_fkey"
FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PriceChangeLog" ADD CONSTRAINT "PriceChangeLog_listingId_fkey"
FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PriceChangeLog" ADD CONSTRAINT "PriceChangeLog_priceRecordId_fkey"
FOREIGN KEY ("priceRecordId") REFERENCES "PriceRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PriceChangeLog" ADD CONSTRAINT "PriceChangeLog_previousPriceRecordId_fkey"
FOREIGN KEY ("previousPriceRecordId") REFERENCES "PriceRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PriceChangeLog" ADD CONSTRAINT "PriceChangeLog_harvestAttemptId_fkey"
FOREIGN KEY ("harvestAttemptId") REFERENCES "HarvestAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_shopId_fkey"
FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_listingId_fkey"
FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_submittedById_fkey"
FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_reviewedById_fkey"
FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Preserve the legacy primary listing URL as the first active inventory link.
INSERT INTO "ListingSource" (
  "id", "shopId", "listingId", "productId", "url", "canonicalUrl", "sourceKey",
  "kind", "locatorHash", "isPrimary", "status", "origin", "firstSeenAt",
  "lastSeenAt", "createdAt", "updatedAt"
)
SELECT
  'src_' || md5(l."shopId" || ':' || l."id" || ':' || l."url"),
  l."shopId", l."id", l."productId", l."url", l."url",
  md5(l."shopId" || ':' || l."url" || ':'),
  'DETAIL_PAGE', '', true, 'ACTIVE', 'SEED', l."firstSeenAt", l."lastSeenAt",
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Listing" l
WHERE l."url" IS NOT NULL AND l."url" <> ''
ON CONFLICT ("shopId", "url", "locatorHash") DO NOTHING;
