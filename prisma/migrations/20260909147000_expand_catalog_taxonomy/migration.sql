-- Expand the shared taxonomy for non-grocery provider catalogs.  Category
-- identities are country-neutral; each country receives its own category row
-- so existing country/category routes remain unchanged.
WITH defs(slug, name, emoji, sort_order) AS (
  VALUES
    ('toys-games', 'Toys & games', '🎲', 20),
    ('stationery-books', 'Stationery & books', '📚', 21),
    ('beauty-cosmetics', 'Beauty & cosmetics', '💄', 22),
    ('clothing-accessories', 'Clothing & accessories', '👜', 23),
    ('electronics', 'Electronics', '🔌', 24),
    ('home-kitchen', 'Home & kitchen', '🍳', 25),
    ('sports-outdoors', 'Sports & outdoors', '⚽', 26),
    ('baby-kids', 'Baby & kids', '🧸', 27),
    ('automotive-tools', 'Automotive & tools', '🛠️', 28),
    ('general-merchandise', 'General merchandise', '📦', 99)
)
INSERT INTO "CategoryIdentity" ("id", "slug", "name", "emoji", "sortOrder", "createdAt", "updatedAt")
SELECT 'cat_' || md5(d.slug), d.slug, d.name, d.emoji, d.sort_order, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM defs d
ON CONFLICT ("slug") DO UPDATE SET "name" = EXCLUDED."name", "emoji" = EXCLUDED."emoji";

WITH defs(slug, name, emoji, sort_order) AS (
  VALUES
    ('toys-games', 'Toys & games', '🎲', 20),
    ('stationery-books', 'Stationery & books', '📚', 21),
    ('beauty-cosmetics', 'Beauty & cosmetics', '💄', 22),
    ('clothing-accessories', 'Clothing & accessories', '👜', 23),
    ('electronics', 'Electronics', '🔌', 24),
    ('home-kitchen', 'Home & kitchen', '🍳', 25),
    ('sports-outdoors', 'Sports & outdoors', '⚽', 26),
    ('baby-kids', 'Baby & kids', '🧸', 27),
    ('automotive-tools', 'Automotive & tools', '🛠️', 28),
    ('general-merchandise', 'General merchandise', '📦', 99)
)
INSERT INTO "Category" ("id", "canonicalCategoryId", "countryId", "slug", "name", "emoji", "sortOrder", "origin", "status")
SELECT 'cat_' || md5(country."id" || ':' || d.slug), ci."id", country."id", d.slug, d.name, d.emoji, d.sort_order, 'STANDARD', 'ACTIVE'
FROM defs d
JOIN "CategoryIdentity" ci ON ci."slug" = d.slug
CROSS JOIN "Country" country
ON CONFLICT ("countryId", "canonicalCategoryId") DO UPDATE
SET "name" = EXCLUDED."name", "emoji" = EXCLUDED."emoji", "sortOrder" = EXCLUDED."sortOrder";

WITH meta(slug, keywords, aliases) AS (
  VALUES
    ('toys-games', '["toy","game","puzzle","doll","ball","slime"]', '["play"]'),
    ('stationery-books', '["book","pencil","pen","paper","notebook","diary","scissor","glue"]', '["school"]'),
    ('beauty-cosmetics', '["cosmetic","makeup","serum","retinol","mascara","lipstick","skincare"]', '["beauty"]'),
    ('clothing-accessories', '["shirt","dress","costume","bag","backpack","shoe","bracelet"]', '["fashion"]'),
    ('electronics', '["electronic","charger","battery","microphone","speaker","lamp","cable"]', '["gadget"]'),
    ('home-kitchen', '["kitchen","pan","pot","plate","cup","bottle","storage"]', '["home"]'),
    ('sports-outdoors', '["football","cricket","badminton","racket","fitness","yoga"]', '["sport"]'),
    ('baby-kids', '["baby","infant","diaper","feeding"]', '["kids"]'),
    ('automotive-tools', '["car","bike","motor","tool","drill","wrench"]', '["auto"]'),
    ('general-merchandise', '[]', '[]')
)
INSERT INTO "CategoryMeta" ("id", "categoryId", "keywords", "aliases", "updatedAt")
SELECT 'meta_' || md5(c."id"), c."id", m.keywords, m.aliases, CURRENT_TIMESTAMP
FROM meta m
JOIN "Category" c ON c."slug" = m.slug
ON CONFLICT ("categoryId") DO UPDATE
SET "keywords" = EXCLUDED."keywords", "aliases" = EXCLUDED."aliases";

-- Generic nodes provide the trend/grouping layer without merging exact
-- ProductIdentity rows or changing the raw shop source projection.
WITH defs(id, slug, name, category_slug, keywords, sort_order) AS (
  VALUES
    ('generic-atta', 'atta', 'Atta', 'rice-grains', '["atta","flour","maida"]', 2),
    ('generic-toys-games', 'toys-games', 'Toys & games', 'toys-games', '["toy","game","puzzle","doll","ball"]', 1),
    ('generic-stationery-books', 'stationery-books', 'Stationery & books', 'stationery-books', '["book","pencil","pen","paper"]', 1),
    ('generic-beauty-cosmetics', 'beauty-cosmetics', 'Beauty & cosmetics', 'beauty-cosmetics', '["cosmetic","makeup","serum"]', 1),
    ('generic-clothing-accessories', 'clothing-accessories', 'Clothing & accessories', 'clothing-accessories', '["shirt","dress","bag","shoe"]', 1),
    ('generic-electronics', 'electronics', 'Electronics', 'electronics', '["charger","battery","microphone"]', 1),
    ('generic-home-kitchen', 'home-kitchen', 'Home & kitchen', 'home-kitchen', '["kitchen","pan","pot"]', 1),
    ('generic-sports-outdoors', 'sports-outdoors', 'Sports & outdoors', 'sports-outdoors', '["football","cricket","fitness"]', 1),
    ('generic-baby-kids', 'baby-kids', 'Baby & kids', 'baby-kids', '["baby","diaper","kids"]', 1),
    ('generic-automotive-tools', 'automotive-tools', 'Automotive & tools', 'automotive-tools', '["car","bike","tool"]', 1),
    ('generic-general-merchandise', 'general-merchandise', 'General merchandise', 'general-merchandise', '[]', 99)
)
INSERT INTO "GenericProduct" ("id", "categoryIdentityId", "slug", "name", "keywords", "sortOrder", "updatedAt")
SELECT d.id, c."id", d.slug, d.name, d.keywords, d.sort_order, CURRENT_TIMESTAMP
FROM defs d JOIN "CategoryIdentity" c ON c."slug" = d.category_slug
ON CONFLICT ("categoryIdentityId", "slug") DO UPDATE SET "name" = EXCLUDED."name", "keywords" = EXCLUDED."keywords";

-- Category-level generic roots are a safe fallback for exact products that do
-- not have a more specific commodity node. They do not merge ProductIdentity
-- rows; they only provide a grouping target for navigation and trends.
INSERT INTO "GenericProduct" ("id", "categoryIdentityId", "slug", "name", "keywords", "sortOrder", "updatedAt")
SELECT 'generic-category-' || ci."slug", ci."id", 'category-' || ci."slug", ci."name", '[]', 100, CURRENT_TIMESTAMP
FROM "CategoryIdentity" ci
WHERE ci."slug" <> 'uncategorized'
ON CONFLICT ("categoryIdentityId", "slug") DO NOTHING;
UPDATE "GenericProduct" child SET "parentId" = parent."id"
FROM "GenericProduct" parent
WHERE child."id" = 'generic-atta' AND parent."id" = 'generic-category-rice-grains';

-- Deterministically classify the formerly uncategorized imported rows.  The
-- order is deliberate: specific product types win over broad words such as
-- “kids” or “care”.  Existing non-placeholder categories are preserved.
WITH classified AS (
  SELECT p."id",
    CASE
      WHEN c."slug" <> 'uncategorized' THEN c."id"
      WHEN lower(COALESCE(p."name", '')) ~ '(atta|maida|flour)' THEN (SELECT staple."id" FROM "Category" staple WHERE staple."countryId" = country."id" AND staple."slug" = 'rice-grains')
      WHEN lower(COALESCE(p."name", '')) ~ '(pencil|pen |paper|notebook|diary|book|clip|sharpener|sharpner|scissor|glue|sticker)' THEN 'cat_' || md5(country."id" || ':stationery-books')
      WHEN lower(COALESCE(p."name", '')) ~ '(toy|puzzle|doll|slime|pop it|rubik|lego|game|play set|teddy)' THEN 'cat_' || md5(country."id" || ':toys-games')
      WHEN lower(COALESCE(p."name", '')) ~ '(serum|retinol|cosmetic|makeup|mascara|lipstick|foundation|blush|toner|skincare|nail polish)' THEN 'cat_' || md5(country."id" || ':beauty-cosmetics')
      WHEN lower(COALESCE(p."name", '')) ~ '(shirt|dress|costume|backpack|handbag|shoe|sandal|slipper|bracelet|necklace|hair band)' THEN 'cat_' || md5(country."id" || ':clothing-accessories')
      WHEN lower(COALESCE(p."name", '')) ~ '(charger|battery|microphone|speaker|walkie|cable|headphone|earphone|lamp|bulb|iron)' THEN 'cat_' || md5(country."id" || ':electronics')
      WHEN lower(COALESCE(p."name", '')) ~ '(football|cricket|badminton|racket|gym|fitness|yoga|camping)' THEN 'cat_' || md5(country."id" || ':sports-outdoors')
      WHEN lower(COALESCE(p."name", '')) ~ '(diaper|baby|infant|feeding bottle|pacifier)' THEN 'cat_' || md5(country."id" || ':baby-kids')
      WHEN lower(COALESCE(p."name", '')) ~ '(car |bike|motor|drill|wrench|screwdriver|tool set)' THEN 'cat_' || md5(country."id" || ':automotive-tools')
      WHEN lower(COALESCE(p."name", '')) ~ '(kitchen|frying pan|saucepan|casserole|plate|cutlery|storage box|thermos|water bottle)' THEN 'cat_' || md5(country."id" || ':home-kitchen')
      ELSE 'cat_' || md5(country."id" || ':general-merchandise')
    END AS "categoryId"
  FROM "Product" p
  JOIN "Category" c ON c."id" = p."categoryId"
  JOIN "Country" country ON country."id" = p."countryId"
  WHERE c."slug" = 'uncategorized'
)
UPDATE "Product" p SET "categoryId" = classified."categoryId"
FROM classified WHERE p."id" = classified."id";

-- Attach matching generic roots to newly classified exact identities.  Keep
-- existing product-specific generic links (Rice, Basmati Rice, etc.) intact.
UPDATE "ProductIdentity" identity
SET "genericProductId" = generic."id"
FROM "Product" p
JOIN "Category" category ON category."id" = p."categoryId"
JOIN "GenericProduct" generic ON generic."slug" = category."slug"
WHERE p."canonicalProductId" = identity."id"
  AND category."slug" IN ('toys-games','stationery-books','beauty-cosmetics','clothing-accessories','electronics','home-kitchen','sports-outdoors','baby-kids','automotive-tools','general-merchandise');

-- Atta is a generic product (not a category). It lives under the shared
-- rice/grains category and can therefore be shown as the generic breadcrumb
-- between the category path and the exact branded product.
UPDATE "ProductIdentity" identity
SET "genericProductId" = generic."id"
FROM "Product" p
JOIN "GenericProduct" generic ON generic."slug" = 'atta'
WHERE p."canonicalProductId" = identity."id"
  AND lower(COALESCE(p."name", '')) ~ '(atta|maida|wheat flour)';

-- Any remaining exact identity without a grouping gets a category-level root
-- when one exists; this makes the generic page/trend contract total without
-- collapsing exact products.
UPDATE "ProductIdentity" identity
SET "genericProductId" = generic."id"
FROM "Product" p
JOIN "Category" category ON category."id" = p."categoryId"
JOIN "GenericProduct" generic ON generic."slug" = 'category-' || category."slug"
  AND generic."categoryIdentityId" = category."canonicalCategoryId"
WHERE p."canonicalProductId" = identity."id"
  AND identity."genericProductId" IS NULL;
