-- An exact identity can be present in several countries, but its generic
-- product must always live under the category used by its country products.
-- Re-home legacy mismatches to a category-local inactive review bucket when
-- no concrete generic exists; this preserves the required non-null link.
DO $$
DECLARE r record; target text; slug text;
BEGIN
  FOR r IN
    SELECT i.id, c."canonicalCategoryId" category_id
    FROM "ProductIdentity" i
    JOIN LATERAL (
      SELECT p."categoryId", count(*) n
      FROM "Product" p WHERE p."canonicalProductId"=i.id
      GROUP BY p."categoryId" ORDER BY n DESC, p."categoryId" LIMIT 1
    ) pc ON true
    JOIN "Category" c ON c.id=pc."categoryId"
    JOIN "GenericProduct" g ON g.id=i."genericProductId"
    WHERE g."categoryIdentityId" <> c."canonicalCategoryId"
  LOOP
    SELECT g.id INTO target
    FROM "GenericProduct" g
    WHERE g."categoryIdentityId"=r.category_id
      AND g.active=true AND g.slug NOT LIKE 'category-%' AND g.slug NOT LIKE 'auto-%'
    ORDER BY g."sortOrder",g.name,g.id LIMIT 1;
    IF target IS NULL THEN
      slug := 'unclassified-' || md5(r.category_id);
      target := 'generic-' || md5(r.category_id);
      INSERT INTO "GenericProduct" (id,"categoryIdentityId",slug,name,keywords,active,"createdAt","updatedAt")
      VALUES (target,r.category_id,slug,'Unclassified product','[]',false,NOW(),NOW())
      ON CONFLICT ("categoryIdentityId",slug) DO UPDATE SET active=false;
    END IF;
    UPDATE "ProductIdentity" SET "genericProductId"=target,"updatedAt"=NOW() WHERE id=r.id;
  END LOOP;
END $$;
