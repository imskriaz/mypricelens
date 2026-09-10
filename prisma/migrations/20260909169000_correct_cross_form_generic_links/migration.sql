-- Correct obvious provider-title collisions introduced by substring matching.
DO $$
DECLARE oil text; lotion text;
BEGIN
  SELECT id INTO oil FROM "GenericProduct" WHERE slug='blended-oil' AND active=true ORDER BY id LIMIT 1;
  SELECT id INTO lotion FROM "GenericProduct" WHERE slug='lotion' AND active=true ORDER BY id LIMIT 1;
  IF oil IS NOT NULL THEN
    UPDATE "ProductIdentity" SET "genericProductId"=oil,"updatedAt"=NOW()
    WHERE "genericProductId" IN (SELECT id FROM "GenericProduct" WHERE slug='rice')
      AND lower("canonicalName") ~ '(rice bran oil|rice oil)';
  END IF;
  IF lotion IS NOT NULL THEN
    UPDATE "ProductIdentity" SET "genericProductId"=lotion,"updatedAt"=NOW()
    WHERE "genericProductId" IN (SELECT id FROM "GenericProduct" WHERE slug='liquid-milk')
      AND lower("canonicalName") ~ '(lotion|moisturizer|moisturiser)';
  END IF;
END $$;
