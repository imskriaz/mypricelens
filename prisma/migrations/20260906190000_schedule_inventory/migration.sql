-- This migration is deliberately idempotent. Early development builds briefly
-- included these columns in the preceding proof migration; existing databases
-- may therefore have either shape while the committed chain must support both.
ALTER TABLE "Shop"
ADD COLUMN IF NOT EXISTS "scheduleTimezone" TEXT NOT NULL DEFAULT 'Asia/Dhaka',
ADD COLUMN IF NOT EXISTS "scheduleWindowStart" TEXT NOT NULL DEFAULT '00:00',
ADD COLUMN IF NOT EXISTS "scheduleWindowEnd" TEXT NOT NULL DEFAULT '23:59',
ADD COLUMN IF NOT EXISTS "scheduleJitterMinutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN IF NOT EXISTS "scheduleMaxRetries" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN IF NOT EXISTS "scheduleRetryCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "scheduleBackoffMinutes" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN IF NOT EXISTS "schedulePriority" INTEGER NOT NULL DEFAULT 50,
ADD COLUMN IF NOT EXISTS "scheduleProofLimit" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN IF NOT EXISTS "scheduleMaxItems" INTEGER NOT NULL DEFAULT 80,
ADD COLUMN IF NOT EXISTS "nextSyncAt" TIMESTAMP(3);

ALTER TABLE "UserReport" ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT;
ALTER TABLE "PriceChangeLog"
ADD COLUMN IF NOT EXISTS "sourceKind" TEXT NOT NULL DEFAULT 'DETAIL_PAGE',
ADD COLUMN IF NOT EXISTS "locatorType" TEXT,
ADD COLUMN IF NOT EXISTS "itemLocator" TEXT;

CREATE TABLE IF NOT EXISTS "ListingSource" (
  "id" TEXT NOT NULL, "shopId" TEXT NOT NULL, "listingId" TEXT, "productId" TEXT,
  "url" TEXT NOT NULL, "canonicalUrl" TEXT NOT NULL, "sourceKey" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'DETAIL_PAGE', "locatorType" TEXT, "itemLocator" TEXT,
  "locatorHash" TEXT NOT NULL DEFAULT '', "fieldMap" TEXT, "isPrimary" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'PENDING', "origin" TEXT NOT NULL DEFAULT 'DISCOVERED', "decision" TEXT,
  "candidateName" TEXT, "candidateUnit" TEXT, "candidateBrand" TEXT, "candidateImageUrl" TEXT,
  "candidatePrice" DOUBLE PRECISION, "candidateInStock" BOOLEAN, "submittedById" TEXT, "reviewedById" TEXT,
  "reviewNote" TEXT, "reviewedAt" TIMESTAMP(3), "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "lastFetchedAt" TIMESTAMP(3),
  "lastFetchStatus" TEXT, "lastError" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "ListingSource_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ListingSource_sourceKey_key" ON "ListingSource"("sourceKey");
CREATE UNIQUE INDEX IF NOT EXISTS "ListingSource_shopId_url_locatorHash_key" ON "ListingSource"("shopId", "url", "locatorHash");
CREATE INDEX IF NOT EXISTS "Shop_syncEnabled_nextSyncAt_schedulePriority_idx" ON "Shop"("syncEnabled", "nextSyncAt", "schedulePriority");
CREATE INDEX IF NOT EXISTS "ListingSource_shopId_status_kind_idx" ON "ListingSource"("shopId", "status", "kind");
CREATE INDEX IF NOT EXISTS "ListingSource_listingId_status_idx" ON "ListingSource"("listingId", "status");
CREATE INDEX IF NOT EXISTS "ListingSource_productId_status_idx" ON "ListingSource"("productId", "status");
CREATE INDEX IF NOT EXISTS "ListingSource_status_createdAt_idx" ON "ListingSource"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "ListingSource_submittedById_createdAt_idx" ON "ListingSource"("submittedById", "createdAt");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ListingSource_shopId_fkey') THEN
    ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ListingSource_listingId_fkey') THEN
    ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ListingSource_productId_fkey') THEN
    ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ListingSource_submittedById_fkey') THEN
    ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ListingSource_reviewedById_fkey') THEN
    ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

INSERT INTO "ListingSource" (
  "id", "shopId", "listingId", "productId", "url", "canonicalUrl", "sourceKey",
  "kind", "locatorHash", "isPrimary", "status", "origin", "firstSeenAt", "lastSeenAt", "createdAt", "updatedAt"
)
SELECT 'src_' || md5(l."shopId" || ':' || l."id" || ':' || l."url"), l."shopId", l."id", l."productId", l."url", l."url",
  md5(l."shopId" || ':' || l."url" || ':'), 'DETAIL_PAGE', '', true, 'ACTIVE', 'SEED', l."firstSeenAt", l."lastSeenAt", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Listing" l
WHERE l."url" IS NOT NULL AND l."url" <> ''
  AND NOT EXISTS (SELECT 1 FROM "Listing" prior WHERE prior."shopId"=l."shopId" AND prior."url"=l."url" AND prior."id" < l."id")
ON CONFLICT ("sourceKey") DO NOTHING;
