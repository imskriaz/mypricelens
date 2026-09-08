ALTER TABLE "ListingSource" ADD COLUMN "harvestAttemptId" TEXT;
CREATE INDEX "ListingSource_harvestAttemptId_idx" ON "ListingSource"("harvestAttemptId");
ALTER TABLE "ListingSource" ADD CONSTRAINT "ListingSource_harvestAttemptId_fkey" FOREIGN KEY ("harvestAttemptId") REFERENCES "HarvestAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
