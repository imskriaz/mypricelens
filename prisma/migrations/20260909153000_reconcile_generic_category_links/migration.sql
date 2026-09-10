-- Reconcile every exact identity's fallback group with the category of its
-- country product. This is needed when one identity was previously assigned a
-- generic based on an older placeholder category.
UPDATE "ProductIdentity" identity
SET "genericProductId" = fallback."id"
FROM "Product" product
JOIN "Category" category ON category."id" = product."categoryId"
JOIN "GenericProduct" fallback
  ON fallback."slug" = 'category-' || category."slug"
 AND fallback."categoryIdentityId" = category."canonicalCategoryId"
WHERE product."canonicalProductId" = identity."id"
  AND identity."genericProductId" IS DISTINCT FROM fallback."id"
  AND NOT EXISTS (
    SELECT 1 FROM "Product" conflicting
    JOIN "Category" conflicting_category ON conflicting_category."id" = conflicting."categoryId"
    WHERE conflicting."canonicalProductId" = identity."id"
      AND conflicting_category."canonicalCategoryId" <> category."canonicalCategoryId"
  );
