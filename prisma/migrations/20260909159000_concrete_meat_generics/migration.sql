-- Category buckets are not generic products. Add concrete meat labels and
-- assign provider identities by explicit product names.
UPDATE "GenericProduct" SET name='Beef meat', "updatedAt"=NOW() WHERE slug='beef';

INSERT INTO "GenericProduct" (id, "categoryIdentityId", "parentId", slug, name, keywords, "sortOrder", active, "createdAt", "updatedAt")
SELECT 'generic-shrimp', ci.id, NULL, 'shrimp', 'Shrimp', '["shrimp","chingri"]', 24, true, NOW(), NOW()
FROM "CategoryIdentity" ci
WHERE ci.slug='meat-fish'
  AND NOT EXISTS (SELECT 1 FROM "GenericProduct" WHERE slug='shrimp');

INSERT INTO "GenericProduct" (id, "categoryIdentityId", "parentId", slug, name, keywords, "sortOrder", active, "createdAt", "updatedAt")
SELECT 'generic-prawn', ci.id, NULL, 'prawn', 'Prawn', '["prawn","chingri"]', 25, true, NOW(), NOW()
FROM "CategoryIdentity" ci
WHERE ci.slug='meat-fish'
  AND NOT EXISTS (SELECT 1 FROM "GenericProduct" WHERE slug='prawn');

UPDATE "ProductIdentity" pi
SET "genericProductId" = CASE
  WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(prawn)([^a-z]|$)' THEN 'generic-prawn'
  WHEN lower(pi."canonicalName") ~ '(^|[^a-z])(shrimp|chingri)([^a-z]|$)' THEN 'generic-shrimp'
  WHEN lower(pi."canonicalName") ~ '(^|[^a-z])beef([^a-z]|$)' THEN (SELECT id FROM "GenericProduct" WHERE slug='beef')
  ELSE pi."genericProductId"
END,
"updatedAt"=NOW()
WHERE EXISTS (SELECT 1 FROM "Product" p WHERE p."canonicalProductId"=pi.id);

-- Meat generics always live beneath the meat & fish subcategory in each
-- country, including identities that were previously on a broad fallback.
UPDATE "Product" p
SET "categoryId" = target.id, "updatedAt"=NOW()
FROM "ProductIdentity" pi
JOIN "GenericProduct" gp ON gp.id=pi."genericProductId"
JOIN "Category" target ON target."canonicalCategoryId"=gp."categoryIdentityId"
WHERE p."canonicalProductId"=pi.id
  AND target."countryId"=p."countryId"
  AND gp.slug IN ('beef','chicken','fish','mutton','shrimp','prawn')
  AND p."categoryId"<>target.id;
