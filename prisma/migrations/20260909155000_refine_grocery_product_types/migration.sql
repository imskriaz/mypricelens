-- Fill the remaining gaps in provider category vocabulary (fish varieties,
-- dairy, staples and produce). “General merchandise” remains only for truly
-- unclassifiable items; it is never presented as the old Other market item.
WITH classified AS (
  SELECT product."id", product."countryId",
    CASE
      WHEN lower(product."name") ~ '(fish|chingri|shrimp|prawn|koi |rui |rui$|katla|hilsa|ilish|boal|pabda|pangus|telapia|tilapia|koral|ayer|bata |gulsha|tengra|loitta|karfu|chapila|bele |batashi|carp|balachaw)' THEN 'meat-fish'
      WHEN lower(product."name") ~ '(milk|dano|cerelac|ice cream|igloo|yogurt|yoghurt|curd|cheese|butter|cream)' THEN 'dairy-eggs'
      WHEN lower(product."name") ~ '(oil|ghee|soyebean|soybean|mustard oil|sunflower)' THEN 'oil-ghee'
      WHEN lower(product."name") ~ '(mango|apple|orange|banana|dates|date |guava|grape|papaya|watermelon|fruit)' THEN 'fruits'
      WHEN lower(product."name") ~ '(fish|meat|chicken|beef|mutton)' THEN 'meat-fish'
      WHEN lower(product."name") ~ '(mask|condom|intimate wash|sanitary|pad |wet wipes|facewash)' THEN 'personal-care'
      WHEN lower(product."name") ~ '(stapler|staple|ruler|marker|eraser|notebook|book|pencil|pen |paper)' THEN 'stationery-books'
      WHEN lower(product."name") ~ '(masala|spice|cumin|jeera|chilli|turmaric|turmeric|coriander|dhonia|kheer mix|khichuri|haleem|semai|vermicelli|noodle|pickle|sauce|snack|chanachur|chickpea|chick peas|bason|beshon|honey|dates)' THEN 'bakery-pantry'
      WHEN lower(product."name") ~ '(washer|pliers|hammer|wrench|screwdriver|drill|tool)' THEN 'automotive-tools'
      WHEN lower(product."name") ~ '(7up|sprite|cola|soda|juice|drink|beverage|water|tea|coffee|bulldozer can)' THEN 'beverages'
      ELSE NULL
    END AS target_slug
  FROM "Product" product
)
UPDATE "Product" product
SET "categoryId" = target."id"
FROM classified
JOIN "Category" target ON target."slug" = classified.target_slug AND target."countryId" = classified."countryId"
WHERE product."id" = classified."id" AND classified.target_slug IS NOT NULL AND product."categoryId" <> target."id";

UPDATE "ProductIdentity" identity
SET "genericProductId" = fallback."id"
FROM "Product" product
JOIN "Category" category ON category."id" = product."categoryId"
JOIN "GenericProduct" fallback ON fallback."slug" = 'category-' || category."slug" AND fallback."categoryIdentityId" = category."canonicalCategoryId"
WHERE product."canonicalProductId" = identity."id"
  AND NOT EXISTS (
    SELECT 1 FROM "Product" other
    JOIN "Category" other_category ON other_category."id" = other."categoryId"
    WHERE other."canonicalProductId" = identity."id" AND other_category."canonicalCategoryId" <> category."canonicalCategoryId"
  )
  AND identity."genericProductId" IS DISTINCT FROM fallback."id";
