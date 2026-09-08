CREATE TABLE "CategoryIdentity" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "emoji" TEXT NOT NULL DEFAULT '📦',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CategoryIdentity_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CategoryIdentity_slug_key" ON "CategoryIdentity"("slug");
ALTER TABLE "Category" ADD COLUMN "canonicalCategoryId" TEXT;
INSERT INTO "CategoryIdentity" ("id", "slug", "name", "emoji", "sortOrder", "createdAt", "updatedAt")
SELECT 'cat_' || md5("slug"), "slug", min("name"), min("emoji"), min("sortOrder"), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Category" GROUP BY "slug";
UPDATE "Category" c SET "canonicalCategoryId"=i."id" FROM "CategoryIdentity" i WHERE i."slug"=c."slug";
ALTER TABLE "Category" ALTER COLUMN "canonicalCategoryId" SET NOT NULL;
ALTER TABLE "Category" ADD CONSTRAINT "Category_canonicalCategoryId_fkey" FOREIGN KEY ("canonicalCategoryId") REFERENCES "CategoryIdentity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Category_countryId_canonicalCategoryId_key" ON "Category"("countryId", "canonicalCategoryId");
CREATE INDEX "Category_canonicalCategoryId_status_idx" ON "Category"("canonicalCategoryId", "status");
