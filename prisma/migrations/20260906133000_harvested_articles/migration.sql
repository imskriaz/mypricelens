-- Keep automatically collected articles separate from user-authored
-- CommunityPost rows and retain the feed/publisher provenance for every item.
CREATE TABLE "ArticleSource" (
    "id" TEXT NOT NULL,
    "countryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "feedUrl" TEXT NOT NULL,
    "homepageUrl" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "intervalHours" INTEGER NOT NULL DEFAULT 6,
    "lastFetchedAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ArticleSource_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "HarvestedArticle" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "url" TEXT NOT NULL,
    "imageUrl" TEXT,
    "author" TEXT,
    "publisherName" TEXT,
    "publisherUrl" TEXT,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contentHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'VISIBLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HarvestedArticle_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ArticleSource_countryId_feedUrl_key" ON "ArticleSource"("countryId", "feedUrl");
CREATE INDEX "ArticleSource_countryId_active_idx" ON "ArticleSource"("countryId", "active");
CREATE UNIQUE INDEX "HarvestedArticle_url_key" ON "HarvestedArticle"("url");
CREATE INDEX "HarvestedArticle_sourceId_status_publishedAt_idx" ON "HarvestedArticle"("sourceId", "status", "publishedAt");
CREATE INDEX "HarvestedArticle_status_publishedAt_idx" ON "HarvestedArticle"("status", "publishedAt");

ALTER TABLE "ArticleSource" ADD CONSTRAINT "ArticleSource_countryId_fkey"
  FOREIGN KEY ("countryId") REFERENCES "Country"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HarvestedArticle" ADD CONSTRAINT "HarvestedArticle_sourceId_fkey"
  FOREIGN KEY ("sourceId") REFERENCES "ArticleSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
