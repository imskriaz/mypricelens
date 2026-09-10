DO $$
DECLARE toy_cat text; fishing text;
BEGIN
  SELECT id INTO toy_cat FROM "CategoryIdentity" WHERE slug='toys-games';
  SELECT id INTO fishing FROM "GenericProduct" WHERE slug='fishing-game' AND "categoryIdentityId"=toy_cat ORDER BY id LIMIT 1;
  IF fishing IS NOT NULL THEN
    UPDATE "ProductIdentity" SET "genericProductId"=fishing,"updatedAt"=NOW()
    WHERE lower("canonicalName") ~ 'fishing[[:space:]]*(game|pool|table|set)';
    UPDATE "Product" p SET "categoryId"=(SELECT c.id FROM "Category" c WHERE c."countryId"=p."countryId" AND c."canonicalCategoryId"=toy_cat ORDER BY c.id LIMIT 1)
    WHERE p."canonicalProductId" IN (SELECT i.id FROM "ProductIdentity" i WHERE i."genericProductId"=fishing)
      AND EXISTS (SELECT 1 FROM "Category" c WHERE c."countryId"=p."countryId" AND c."canonicalCategoryId"=toy_cat);
  END IF;
END $$;
