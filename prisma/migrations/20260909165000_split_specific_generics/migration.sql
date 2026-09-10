-- Keep generic products at a pinpoint product-form level.  Broad oil/milk
-- buckets are retained only as historical assignment targets while every
-- identifiable identity is moved to its concrete product generic.
DO $$
DECLARE
  oil_cat text; dairy_cat text; household_cat text;
  g_mustard text; g_olive text; g_sun text; g_soy text; g_coconut text;
  g_sesame text; g_groundnut text; g_blended text; g_ghee text;
  g_milk_powder text; g_liquid_milk text; g_aerosol text;
BEGIN
  SELECT id INTO oil_cat FROM "CategoryIdentity" WHERE slug='oil-ghee';
  SELECT id INTO dairy_cat FROM "CategoryIdentity" WHERE slug='dairy-eggs';
  SELECT id INTO household_cat FROM "CategoryIdentity" WHERE slug='household';

  INSERT INTO "GenericProduct" (id,"categoryIdentityId",slug,name,keywords,active,"createdAt","updatedAt")
  VALUES ('generic-mustard-oil',oil_cat,'mustard-oil','Mustard Oil','["mustard","sarisha"]',true,NOW(),NOW())
  ON CONFLICT ("categoryIdentityId",slug) DO UPDATE SET name=EXCLUDED.name,active=true;
  INSERT INTO "GenericProduct" (id,"categoryIdentityId",slug,name,keywords,active,"createdAt","updatedAt")
  VALUES ('generic-milk-powder',dairy_cat,'milk-powder','Milk powder','["milk powder","powdered milk","full cream milk"]',true,NOW(),NOW())
  ON CONFLICT ("categoryIdentityId",slug) DO UPDATE SET name=EXCLUDED.name,active=true;
  INSERT INTO "GenericProduct" (id,"categoryIdentityId",slug,name,keywords,active,"createdAt","updatedAt")
  VALUES ('generic-liquid-milk',dairy_cat,'liquid-milk','Liquid milk','["liquid milk","fresh milk","pasteurised milk","uht milk"]',true,NOW(),NOW())
  ON CONFLICT ("categoryIdentityId",slug) DO UPDATE SET name=EXCLUDED.name,active=true;
  INSERT INTO "GenericProduct" (id,"categoryIdentityId",slug,name,keywords,active,"createdAt","updatedAt")
  VALUES ('generic-aerosol',household_cat,'aerosol','Aerosol','["aerosol","aerosol spray"]',true,NOW(),NOW())
  ON CONFLICT ("categoryIdentityId",slug) DO UPDATE SET name=EXCLUDED.name,active=true;

  SELECT id INTO g_mustard FROM "GenericProduct" WHERE slug='mustard-oil' AND "categoryIdentityId"=oil_cat;
  SELECT id INTO g_olive FROM "GenericProduct" WHERE slug='type-a189cb9baf39647d5621';
  SELECT id INTO g_sun FROM "GenericProduct" WHERE slug='type-f2681f5ad2e7dc560a16';
  SELECT id INTO g_soy FROM "GenericProduct" WHERE slug='type-e87ffd94ee79c932acc4';
  SELECT id INTO g_coconut FROM "GenericProduct" WHERE slug='type-f7cd4123c7cd3300cfcc';
  SELECT id INTO g_sesame FROM "GenericProduct" WHERE slug='type-6a861f379df5168ca33f';
  SELECT id INTO g_groundnut FROM "GenericProduct" WHERE slug='type-001d44ccbfafb4aab39d';
  SELECT id INTO g_blended FROM "GenericProduct" WHERE slug='type-1122d5204eb30ec90137';
  SELECT id INTO g_ghee FROM "GenericProduct" WHERE slug='ghee' AND "categoryIdentityId"=oil_cat;
  SELECT id INTO g_milk_powder FROM "GenericProduct" WHERE slug='milk-powder' AND "categoryIdentityId"=dairy_cat;
  SELECT id INTO g_liquid_milk FROM "GenericProduct" WHERE slug='liquid-milk' AND "categoryIdentityId"=dairy_cat;
  SELECT id INTO g_aerosol FROM "GenericProduct" WHERE slug='aerosol' AND "categoryIdentityId"=household_cat;

  UPDATE "ProductIdentity" i SET "genericProductId" = CASE
    WHEN lower(i."canonicalName") ~ '(aerosol|aerosol spray)' THEN g_aerosol
    WHEN lower(i."canonicalName") ~ '(milk[ -]*(powder|powdered)|powder[ -]*milk|full cream milk powder|skimmed milk powder)' THEN g_milk_powder
    WHEN lower(i."canonicalName") ~ 'milk' AND lower(i."canonicalName") !~ '(powder|formula|condensed|evaporated|milkmaid)' THEN g_liquid_milk
    WHEN lower(i."canonicalName") ~ '(mustard|sarisha|sorisha)[^a-z]*(oil|tel)' THEN g_mustard
    WHEN lower(i."canonicalName") ~ '(olive)[^a-z]*oil' THEN g_olive
    WHEN lower(i."canonicalName") ~ '(sunflower)[^a-z]*oil' THEN g_sun
    WHEN lower(i."canonicalName") ~ '(soyabean|soybean|soya)[^a-z]*oil' THEN g_soy
    WHEN lower(i."canonicalName") ~ '(coconut)[^a-z]*oil' THEN g_coconut
    WHEN lower(i."canonicalName") ~ '(sesame|gingelly|til)[^a-z]*(oil|tel)' THEN g_sesame
    WHEN lower(i."canonicalName") ~ '(groundnut|peanut)[^a-z]*oil' THEN g_groundnut
    WHEN lower(i."canonicalName") ~ '(ghee|clarified butter)' THEN g_ghee
    WHEN lower(i."canonicalName") ~ '(blended|mixed)[^a-z]*oil' THEN g_blended
    ELSE i."genericProductId" END
  WHERE lower(i."canonicalName") ~ '(aerosol|milk|mustard|sarisha|sorisha|olive|sunflower|soyabean|soybean|soya|coconut|sesame|gingelly|til|groundnut|peanut|ghee|blended|mixed)';

  -- Remaining identities in the two broad oil groups are a blended/neutral
  -- cooking oil only when their name is explicitly oil-like; broad nodes are
  -- then hidden from public generic navigation.
  UPDATE "ProductIdentity" i SET "genericProductId"=g_blended
  WHERE i."genericProductId" IN (SELECT id FROM "GenericProduct" WHERE slug IN ('cooking-oil','edible-oil-or-fat'))
    AND lower(i."canonicalName") ~ '(oil|tel|fat)';
  UPDATE "GenericProduct" SET active=false WHERE slug IN ('cooking-oil','edible-oil-or-fat','milk') AND active=true;
END $$;
