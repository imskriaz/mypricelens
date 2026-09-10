-- Preserve every provider scrape as append-only evidence while ListingSource
-- remains the stable pointer/current projection used by catalog workflows.
CREATE TABLE "ListingSourceObservation" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "harvestAttemptId" TEXT,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "matchKey" TEXT NOT NULL,
    "shopProductName" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "canonicalUrl" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "inStock" BOOLEAN NOT NULL,
    "imageUrl" TEXT,
    "unit" TEXT,
    "brand" TEXT,
    "category" TEXT,
    "description" TEXT,
    "sku" TEXT,
    "barcode" TEXT,
    "availabilityEvidence" TEXT,
    "rawMeta" JSONB,
    "sourceKind" TEXT,
    "locatorType" TEXT,
    "itemLocator" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingSourceObservation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ListingSourceObservation_sourceId_observedAt_idx"
ON "ListingSourceObservation"("sourceId", "observedAt");

CREATE INDEX "ListingSourceObservation_harvestAttemptId_idx"
ON "ListingSourceObservation"("harvestAttemptId");

CREATE INDEX "ListingSourceObservation_observedAt_idx"
ON "ListingSourceObservation"("observedAt");

ALTER TABLE "ListingSourceObservation"
ADD CONSTRAINT "ListingSourceObservation_sourceId_fkey"
FOREIGN KEY ("sourceId") REFERENCES "ListingSource"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ListingSourceObservation"
ADD CONSTRAINT "ListingSourceObservation_harvestAttemptId_fkey"
FOREIGN KEY ("harvestAttemptId") REFERENCES "HarvestAttempt"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
