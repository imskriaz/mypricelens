-- Extend community posts with durable article metadata while retaining the
-- existing post source of truth and social targets.
ALTER TABLE "CommunityPost" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'POST';
ALTER TABLE "CommunityPost" ADD COLUMN "title" TEXT;
ALTER TABLE "CommunityPost" ADD COLUMN "imageUrl" TEXT;

CREATE INDEX "CommunityPost_countryId_kind_createdAt_idx"
  ON "CommunityPost"("countryId", "kind", "createdAt");
