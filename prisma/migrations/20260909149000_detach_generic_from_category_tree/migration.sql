-- Category/subcategory hierarchy and generic-product grouping are separate
-- dimensions. Atta is the generic node under the Rice & grains subcategory,
-- not a child generic of a duplicated category node.
UPDATE "GenericProduct"
SET "parentId" = NULL
WHERE "id" = 'generic-atta';
