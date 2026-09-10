-- Use provider-supplied product type/tags as a second classification signal.
-- This resolves opaque SKU-style names (especially Shopify catalogs) without
-- changing exact names, identities, listings, prices, or raw observations.
WITH classified AS (
  SELECT product."id",
    CASE
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(stationery|stationary|school accessories|pencil|notebook|book|paper|office|scissor|glue)') THEN 'stationery-books'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(toy|toys|doll|puzzle|slime|games|game|kids toy|ride-ons|soft toys|inflatables)') THEN 'toys-games'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(cosmetic|makeup|beauty|serum|retinol|perfume|fragrance|skincare|eyes - makeup)') THEN 'beauty-cosmetics'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(clothing|fashion|shirt|dress|costume|backpack|bag|shoe|accessor)') THEN 'clothing-accessories'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(electronic|charger|battery|microphone|speaker|headphone|cable|phone|gadget)') THEN 'electronics'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(kitchenware|kitchen|cookware|home|furniture|storage|thermos|bottle)') THEN 'home-kitchen'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(sport|football|cricket|badminton|fitness|outdoor|swimming)') THEN 'sports-outdoors'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(baby|infant|diaper|toddler|mom & baby)') THEN 'baby-kids'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(automotive|car |motor|bike|tool|drill|wrench)') THEN 'automotive-tools'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(personal care|toothpaste|shampoo|soap|lotion|body care)') THEN 'personal-care'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(household|cleaning|detergent|laundry|tissue|dishwash)') THEN 'household'
      WHEN EXISTS (SELECT 1 FROM "ListingSource" source WHERE source."productId" = product."id" AND lower(COALESCE(source."candidateMeta", '')) ~ '(grocery|packaged food|biscuits|drinks|cooking essentials|fresh|rice|flour|atta|dal|lentil|oil|beverage)') THEN 'bakery-pantry'
      ELSE NULL
    END AS target_slug
  FROM "Product" product
  JOIN "Category" current_category ON current_category."id" = product."categoryId"
  WHERE current_category."slug" = 'general-merchandise'
)
UPDATE "Product" product
SET "categoryId" = target."id"
FROM classified
JOIN "Category" target ON target."slug" = classified.target_slug
WHERE product."id" = classified."id"
  AND target."countryId" = product."countryId"
  AND classified.target_slug IS NOT NULL;

-- Correct generic category compatibility after any category move. Existing
-- specific generic groups (Rice, Atta, etc.) are retained when compatible;
-- otherwise the category-level generic is the honest fallback.
UPDATE "ProductIdentity" identity
SET "genericProductId" = generic."id"
FROM "Product" product
JOIN "Category" category ON category."id" = product."categoryId"
JOIN "GenericProduct" generic ON generic."slug" = 'category-' || category."slug"
  AND generic."categoryIdentityId" = category."canonicalCategoryId"
WHERE product."canonicalProductId" = identity."id"
  AND (identity."genericProductId" IS NULL OR identity."genericProductId" IN (
    SELECT existing."id" FROM "GenericProduct" existing
    WHERE existing."categoryIdentityId" <> category."canonicalCategoryId"
  ));
