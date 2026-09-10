-- The public/admin vocabulary calls this facet "weight". Preserve values
-- created under the earlier internal "pack-size" spelling without creating
-- duplicate feature rows.
DELETE FROM "ProductFeature" old_feature
WHERE old_feature."key"='pack-size'
  AND EXISTS (
    SELECT 1 FROM "ProductFeature" current_feature
    WHERE current_feature."productIdentityId"=old_feature."productIdentityId"
      AND current_feature."key"='weight'
      AND current_feature."normalizedValue"=old_feature."normalizedValue"
  );

UPDATE "ProductFeature" SET "key"='weight' WHERE "key"='pack-size';
