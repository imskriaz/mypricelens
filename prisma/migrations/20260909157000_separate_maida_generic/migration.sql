-- Atta and Maida are distinct generic products. Keep Atta for names that
-- explicitly contain atta, and move maida-only products to their own group.
INSERT INTO "GenericProduct" (id, "categoryIdentityId", "parentId", slug, name, keywords, "sortOrder", active, "createdAt", "updatedAt")
SELECT 'generic-maida', ci.id, NULL, 'maida', 'Maida', '["maida","refined flour","white flour"]', 12, true, NOW(), NOW()
FROM "CategoryIdentity" ci
WHERE ci.slug = 'rice-grains'
  AND NOT EXISTS (SELECT 1 FROM "GenericProduct" gp WHERE gp.slug = 'maida');

UPDATE "ProductIdentity" pi
SET "genericProductId" = 'generic-maida'
WHERE lower(pi."canonicalName") ~ '(^|[^a-z])maida([^a-z]|$)'
  AND lower(pi."canonicalName") !~ '(^|[^a-z])atta([^a-z]|$)';

