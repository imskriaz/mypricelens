-- Restore specific generic-product links after exact-identity reconciliation.
-- Classification is a projection over canonical names; source observations
-- and their provider fields remain unchanged.

UPDATE "GenericProduct"
SET "categoryIdentityId" = (SELECT id FROM "CategoryIdentity" WHERE slug='bakery-pantry'),
    keywords='["maida","refined flour","white flour"]',
    "updatedAt"=NOW()
WHERE slug='maida';

UPDATE "GenericProduct"
SET keywords='["atta","whole wheat flour"]', "updatedAt"=NOW()
WHERE slug='atta';

-- Rows orphaned by a former duplicate country row can reuse the now-unique
-- exact identity with the same normalized display name and base unit.
UPDATE "Product" p
SET "canonicalProductId" = (
  SELECT pi.id
  FROM "ProductIdentity" pi
  WHERE lower(regexp_replace(pi."canonicalName", '[^a-zA-Z0-9]+', '', 'g')) =
        lower(regexp_replace(p.name, '[^a-zA-Z0-9]+', '', 'g'))
    AND lower(regexp_replace(COALESCE(pi."canonicalUnit", ''), '\\s+', '', 'g')) =
        lower(regexp_replace(COALESCE(p.unit, ''), '\\s+', '', 'g'))
  ORDER BY pi.id
  LIMIT 1
)
WHERE p."canonicalProductId" IS NULL
  AND EXISTS (
    SELECT 1 FROM "ProductIdentity" pi
    WHERE lower(regexp_replace(pi."canonicalName", '[^a-zA-Z0-9]+', '', 'g')) =
          lower(regexp_replace(p.name, '[^a-zA-Z0-9]+', '', 'g'))
      AND lower(regexp_replace(COALESCE(pi."canonicalUnit", ''), '\\s+', '', 'g')) =
          lower(regexp_replace(COALESCE(p.unit, ''), '\\s+', '', 'g'))
  );

WITH rules(priority, slug, pattern) AS (
  VALUES
    (10, 'atta', '(^|[^a-z])atta([^a-z]|$)'),
    (20, 'maida', '(^|[^a-z])maida([^a-z]|$)'),
    (30, 'basmati-rice', '(^|[^a-z])basmati([^a-z]|$)'),
    (40, 'rice', '(^|[^a-z])(rice|chawal|chal)([^a-z]|$)'),
    (50, 'lentils', '(^|[^a-z])(dal|lentil|pulse|masoor|mung|moong)([^a-z]|$)'),
    (60, 'cooking-oil', '(cooking oil|soybean oil|sunflower oil|mustard oil|canola oil)'),
    (70, 'ghee', '(^|[^a-z])ghee([^a-z]|$)'),
    (80, 'bread', '(^|[^a-z])(bread|bun|toast|rusk|donut)([^a-z]|$)'),
    (90, 'noodles', '(^|[^a-z])(noodle|noodles|vermicelli|semai)([^a-z]|$)'),
    (100, 'spices', '(^|[^a-z])(spice|masala|turmeric)([^a-z]|$)'),
    (110, 'salt', '(^|[^a-z])salt([^a-z]|$)'),
    (120, 'sugar', '(^|[^a-z])sugar([^a-z]|$)'),
    (130, 'flour', '(^|[^a-z])(flour|besan)([^a-z]|$)'),
    (140, 'chicken', '(^|[^a-z])(chicken|broiler|poultry|murgi)([^a-z]|$)'),
    (150, 'beef', '(^|[^a-z])beef([^a-z]|$)'),
    (160, 'mutton', '(^|[^a-z])(mutton|lamb|goat)([^a-z]|$)'),
    (170, 'fish', '(^|[^a-z])(fish|hilsa|ilish|rui|katla|tilapia)([^a-z]|$)'),
    (180, 'milk', '(^|[^a-z])(milk|full cream)([^a-z]|$)'),
    (190, 'cheese', '(^|[^a-z])(cheese|paneer)([^a-z]|$)'),
    (200, 'yogurt', '(^|[^a-z])(yogurt|yoghurt|curd|doi)([^a-z]|$)'),
    (210, 'eggs', '(^|[^a-z])(egg|eggs)([^a-z]|$)'),
    (220, 'coffee', '(^|[^a-z])(coffee|nescafe|latte)([^a-z]|$)'),
    (230, 'tea', '(^|[^a-z])tea([^a-z]|$)'),
    (240, 'juice', '(^|[^a-z])juice([^a-z]|$)'),
    (250, 'water', '(^|[^a-z])water([^a-z]|$)'),
    (260, 'onions', '(^|[^a-z])(onion|peyaj)([^a-z]|$)'),
    (270, 'potatoes', '(^|[^a-z])(potato|aloo)([^a-z]|$)'),
    (280, 'tomatoes', '(^|[^a-z])tomato([^a-z]|$)'),
    (290, 'apples', '(^|[^a-z])apple([^a-z]|$)'),
    (300, 'bananas', '(^|[^a-z])banana([^a-z]|$)'),
    (310, 'toothpaste', '(^|[^a-z])(toothpaste|tooth powder)([^a-z]|$)'),
    (320, 'shampoo', '(^|[^a-z])(shampoo|conditioner)([^a-z]|$)'),
    (330, 'lotion', '(^|[^a-z])(lotion|moisturizer|moisturiser)([^a-z]|$)'),
    (340, 'soap', '(^|[^a-z])(soap|body wash)([^a-z]|$)'),
    (350, 'dishwashing', '(^|[^a-z])(dishwash|dishwashing)([^a-z]|$)'),
    (360, 'detergent', '(^|[^a-z])(detergent|washing powder|laundry)([^a-z]|$)'),
    (370, 'cleaner', '(^|[^a-z])(cleaner|bleach|harpic)([^a-z]|$)'),
    (380, 'tissue', '(^|[^a-z])(tissue|paper towel)([^a-z]|$)')
), chosen AS (
  SELECT pi.id AS identity_id,
         (SELECT gp.id
          FROM rules r
          JOIN "GenericProduct" gp ON gp.slug=r.slug
          WHERE pi."canonicalName" ~* r.pattern
            AND NOT (r.slug='maida' AND pi."canonicalName" ~* '(^|[^a-z])(zero maida|bread|cake|donut)([^a-z]|$)')
          ORDER BY r.priority
          LIMIT 1) AS generic_id
  FROM "ProductIdentity" pi
)
UPDATE "ProductIdentity" pi
SET "genericProductId"=chosen.generic_id, "updatedAt"=NOW()
FROM chosen
WHERE pi.id=chosen.identity_id AND chosen.generic_id IS NOT NULL;

-- Product category and generic product are two separate layers, but they must
-- point to the same category identity for a coherent breadcrumb.
UPDATE "Product" p
SET "categoryId" = target.id, "updatedAt"=NOW()
FROM "ProductIdentity" pi
JOIN "GenericProduct" gp ON gp.id=pi."genericProductId"
JOIN "Category" target ON target."canonicalCategoryId"=gp."categoryIdentityId"
WHERE p."canonicalProductId"=pi.id
  AND target."countryId"=p."countryId"
  AND p."categoryId"<>target.id;

-- Clear same-day price projections for listings whose current provider state
-- is unavailable. Older in-stock history is intentionally retained.
DELETE FROM "PriceRecord" pr
USING "Listing" l
WHERE pr."listingId"=l.id
  AND l."inStock"=false
  AND pr."recordedAt">=date_trunc('day', NOW());
