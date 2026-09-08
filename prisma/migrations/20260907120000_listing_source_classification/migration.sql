ALTER TABLE "ListingSource" ADD COLUMN "candidateCategoryId" TEXT;
ALTER TABLE "ListingSource" ADD COLUMN "classificationScore" INTEGER;
ALTER TABLE "ListingSource" ADD COLUMN "classificationMethod" TEXT;
ALTER TABLE "ListingSource" ADD COLUMN "llmSuggestion" TEXT;
CREATE INDEX "ListingSource_candidateCategoryId_idx" ON "ListingSource"("candidateCategoryId");
