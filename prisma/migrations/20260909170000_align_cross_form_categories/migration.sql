DO $$
DECLARE oil_cat text; personal_cat text; oil_generic text; lotion_generic text;
BEGIN
  SELECT id INTO oil_cat FROM "CategoryIdentity" WHERE slug='oil-ghee';
  SELECT id INTO personal_cat FROM "CategoryIdentity" WHERE slug='personal-care';
  SELECT id INTO oil_generic FROM "GenericProduct" WHERE slug='blended-oil' AND active=true ORDER BY id LIMIT 1;
  SELECT id INTO lotion_generic FROM "GenericProduct" WHERE slug='lotion' AND active=true ORDER BY id LIMIT 1;
  IF oil_generic IS NOT NULL THEN
    UPDATE "Product" p SET "categoryId"=(SELECT c.id FROM "Category" c WHERE c."countryId"=p."countryId" AND c."canonicalCategoryId"=oil_cat ORDER BY c.id LIMIT 1)
    WHERE p."canonicalProductId" IN (SELECT i.id FROM "ProductIdentity" i WHERE i."genericProductId"=oil_generic)
      AND EXISTS (SELECT 1 FROM "Category" c WHERE c."countryId"=p."countryId" AND c."canonicalCategoryId"=oil_cat);
  END IF;
  IF lotion_generic IS NOT NULL THEN
    UPDATE "Product" p SET "categoryId"=(SELECT c.id FROM "Category" c WHERE c."countryId"=p."countryId" AND c."canonicalCategoryId"=personal_cat ORDER BY c.id LIMIT 1)
    WHERE p."canonicalProductId" IN (SELECT i.id FROM "ProductIdentity" i WHERE i."genericProductId"=lotion_generic)
      AND EXISTS (SELECT 1 FROM "Category" c WHERE c."countryId"=p."countryId" AND c."canonicalCategoryId"=personal_cat);
  END IF;
END $$;
