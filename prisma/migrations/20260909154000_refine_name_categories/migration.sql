-- Refine generic/opaque catalog rows with stable product-type vocabulary.
-- Rules are deliberately conservative and apply to the exact Product row only;
-- the raw provider name and ListingSource evidence remain unchanged.
WITH classified AS (
  SELECT product."id", product."countryId",
    CASE
      WHEN lower(product."name") ~ '(7up|sprite|coca|pepsi|soda|cola|juice|drink|beverage|water|tea|coffee|sarsaparilla|energy drink)' THEN 'beverages'
      WHEN lower(product."name") ~ '(toothpaste|shampoo|soap|lotion|deodorant|sanitary|napkin|face wash|body wash|aloe vera|perfume|serum|retinol|lipstick|makeup)' THEN CASE WHEN lower(product."name") ~ '(serum|retinol|lipstick|makeup|cosmetic|perfume)' THEN 'beauty-cosmetics' ELSE 'personal-care' END
      WHEN lower(product."name") ~ '(aerosol|insect spray|roach|mosquito|detergent|bleach|harpic|cleaner|disinfect|tissue)' THEN 'household'
      WHEN lower(product."name") ~ '(hammer|pliers|screwdriver|wrench|drill|tool set|extension socket|power strip|led |bulb |charger|cable)' THEN CASE WHEN lower(product."name") ~ '(led |bulb |charger|cable|socket|power strip)' THEN 'electronics' ELSE 'automotive-tools' END
      WHEN lower(product."name") ~ '(football|cricket|badminton|racket|fitness|yoga|swimming|sport)' THEN 'sports-outdoors'
      WHEN lower(product."name") ~ '(shirt|dress|costume|backpack|handbag|shoe|sandal|slipper|bracelet|necklace|hair band)' THEN 'clothing-accessories'
      WHEN lower(product."name") ~ '(pencil|pen |paper|notebook|diary|book|clip|sharpener|sharpner|scissor|glue|drawing pad|coloring book|white board)' THEN 'stationery-books'
      WHEN lower(product."name") ~ '(toy|puzzle|doll|slime|pop it|rubik|lego|game|play set|teddy|balloon|birthday|rattle|dinosaur|unicorn)' THEN 'toys-games'
      WHEN lower(product."name") ~ '(diaper|baby|infant|toddler|pacifier|feeding bottle)' THEN 'baby-kids'
      WHEN lower(product."name") ~ '(atta|maida|flour|rice|dal|lentil|pulse|bread|bun|toast|rusk|biscuit|cookie|sauce|chanachur|snack|noodle|pasta|cereal|sugar|salt|spice|honey|jam)' THEN 'bakery-pantry'
      WHEN lower(product."name") ~ '(pan |pot |plate|cutlery|kitchen|casserole|container|storage|lunch box|water bottle)' THEN 'home-kitchen'
      ELSE NULL
    END AS target_slug
  FROM "Product" product
)
UPDATE "Product" product
SET "categoryId" = target."id"
FROM classified
JOIN "Category" target ON target."slug" = classified.target_slug
  AND target."countryId" = classified."countryId"
WHERE product."id" = classified."id"
  AND classified.target_slug IS NOT NULL
  AND product."categoryId" <> target."id";

-- Assign a compatible generic root for changed products. Specific commodity
-- groups (Rice, Atta, etc.) are retained when their category still matches.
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
    SELECT 1 FROM "Product" other
    JOIN "Category" other_category ON other_category."id" = other."categoryId"
    WHERE other."canonicalProductId" = identity."id"
      AND other_category."canonicalCategoryId" <> category."canonicalCategoryId"
  );
