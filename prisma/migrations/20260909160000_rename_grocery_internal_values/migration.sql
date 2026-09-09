-- Canonical internal category values now use the broader market terminology.
UPDATE "Shop" SET "siteCategory" = 'market' WHERE "siteCategory" = 'grocery';
UPDATE "SourceSubmission" SET "siteCategory" = 'market' WHERE "siteCategory" = 'grocery';
UPDATE "CostEntry" SET "category" = 'market' WHERE "category" IN ('grocery', 'groceries');

UPDATE "Category"
SET "name" = 'Other market item'
WHERE "slug" = 'uncategorized' AND "name" = 'Other grocery';

ALTER TABLE "Shop" ALTER COLUMN "siteCategory" SET DEFAULT 'market';
ALTER TABLE "SourceSubmission" ALTER COLUMN "siteCategory" SET DEFAULT 'market';
ALTER TABLE "CostEntry" ALTER COLUMN "category" SET DEFAULT 'market';
