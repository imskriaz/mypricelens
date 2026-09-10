-- Fried dal snack products are not lentils/dal staples. Give the product a
-- concrete snack generic while retaining the exact branded item.
INSERT INTO "GenericProduct" (id, "categoryIdentityId", "parentId", slug, name, keywords, "sortOrder", active, "createdAt", "updatedAt")
SELECT 'generic-snacks', ci.id, NULL, 'snacks', 'Snacks', '["snack","chips","cracker","fried"]', 60, true, NOW(), NOW()
FROM "CategoryIdentity" ci
WHERE ci.slug='bakery-pantry'
  AND NOT EXISTS (SELECT 1 FROM "GenericProduct" WHERE slug='snacks');

UPDATE "ProductIdentity" pi
SET "genericProductId"='generic-snacks', "updatedAt"=NOW()
WHERE lower(pi."canonicalName") ~ '(^|[^a-z])fried[ -]dal([^a-z]|$)';

UPDATE "Product" p
SET "categoryId"=target.id, "updatedAt"=NOW()
FROM "ProductIdentity" pi
JOIN "GenericProduct" gp ON gp.id=pi."genericProductId"
JOIN "Category" target ON target."canonicalCategoryId"=gp."categoryIdentityId"
WHERE p."canonicalProductId"=pi.id
  AND target."countryId"=p."countryId"
  AND lower(pi."canonicalName") ~ '(^|[^a-z])fried[ -]dal([^a-z]|$)'
  AND p."categoryId"<>target.id;

