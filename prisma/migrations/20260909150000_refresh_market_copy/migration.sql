-- Keep seeded shop copy aligned with the broader market scope.
UPDATE "Shop"
SET "tagline" = REPLACE(REPLACE("tagline", 'grocery', 'market'), 'Grocery', 'Market')
WHERE "tagline" ILIKE '%grocery%';

UPDATE "CategoryIdentity"
SET "name" = 'Other market item'
WHERE "slug" = 'uncategorized' AND "name" = 'Other grocery';
