-- “Zero maida” bread is still bread, not the Atta generic. Keep the raw name
-- and exact identity; correct only the grouping link introduced by the broad
-- discovery rule.
UPDATE "ProductIdentity" identity
SET "genericProductId" = bread."id"
FROM "Product" product
JOIN "Category" category ON category."id" = product."categoryId"
JOIN "GenericProduct" bread ON bread."slug" = 'bread'
WHERE product."canonicalProductId" = identity."id"
  AND category."slug" = 'bakery-pantry'
  AND identity."genericProductId" = (SELECT "id" FROM "GenericProduct" WHERE "slug" = 'atta');
