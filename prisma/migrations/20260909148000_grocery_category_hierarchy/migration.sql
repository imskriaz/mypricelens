-- A category is a department; its country-specific children are
-- subcategories. GenericProduct remains a separate country-neutral grouping
-- layer (for example Groceries > Rice & grains > Atta).
INSERT INTO "CategoryIdentity" ("id", "slug", "name", "emoji", "sortOrder", "createdAt", "updatedAt")
VALUES ('cat_' || md5('groceries'), 'groceries', 'Groceries', '🛒', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO UPDATE SET "name" = EXCLUDED."name", "emoji" = EXCLUDED."emoji";

INSERT INTO "Category" ("id", "canonicalCategoryId", "countryId", "slug", "name", "emoji", "sortOrder", "origin", "status")
SELECT 'cat_' || md5(country."id" || ':groceries'), identity."id", country."id", 'groceries', 'Groceries', '🛒', 1, 'STANDARD', 'ACTIVE'
FROM "Country" country
JOIN "CategoryIdentity" identity ON identity."slug" = 'groceries'
ON CONFLICT ("countryId", "canonicalCategoryId") DO UPDATE
SET "name" = EXCLUDED."name", "emoji" = EXCLUDED."emoji", "sortOrder" = EXCLUDED."sortOrder";

-- Grocery departments become subcategories under Groceries. Existing slugs
-- stay stable for bookmarks/API consumers; only their display level changes.
UPDATE "Category" child
SET "parentId" = parent."id"
FROM "Category" parent
WHERE child."slug" IN ('rice-grains','oil-ghee','bakery-pantry','vegetables','fruits','dairy-eggs','meat-fish','beverages')
  AND parent."countryId" = child."countryId"
  AND parent."slug" = 'groceries';

UPDATE "CategoryIdentity"
SET "name" = 'Rice & grains'
WHERE "slug" = 'rice-grains';
UPDATE "Category"
SET "name" = 'Rice & grains'
WHERE "slug" = 'rice-grains';
