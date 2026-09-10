-- Every provider exact identity gets a concrete generic label. This is a
-- deterministic fallback for long-tail catalog items that do not match a
-- curated product-type vocabulary; it never changes the exact product name or
-- any raw provider observation.
CREATE TEMP TABLE _auto_generic_labels ON COMMIT DROP AS
WITH source_rows AS (
  SELECT pi.id AS identity_id,
    MIN(c."canonicalCategoryId") AS category_identity_id,
    regexp_replace(
      regexp_replace(
        CASE WHEN pi."canonicalBrand" IS NOT NULL
          THEN regexp_replace(pi."canonicalName", '^\\s*[^[:space:]]+\\s+', '', 'i')
          ELSE pi."canonicalName" END,
        '\\m[0-9]+([.][0-9]+)?\\s*(kg|kilograms?|g|gm|grams?|l|ltr|liters?|litres?|ml|milliliters?|millilitres?|pcs?|pieces?|pack|packs?)\\M', '', 'gi'
      ),
      '\\s+', ' ', 'g'
    ) AS raw_label
  FROM "ProductIdentity" pi
  JOIN "Product" p ON p."canonicalProductId"=pi.id
  JOIN "Category" c ON c.id=p."categoryId"
  LEFT JOIN "GenericProduct" current ON current.id=pi."genericProductId"
  WHERE p.origin='PROVIDER'
    AND (pi."genericProductId" IS NULL OR current.slug LIKE 'category-%')
  GROUP BY pi.id, pi."canonicalBrand", pi."canonicalName"
), cleaned AS (
  SELECT identity_id, category_identity_id,
    trim(regexp_replace(raw_label, '[()\\[\\]]', '', 'g')) AS label
  FROM source_rows
)
SELECT identity_id, category_identity_id,
  CASE WHEN length(label) < 2 THEN 'Product item' ELSE left(label, 120) END AS label,
  'generic-auto-' || substr(md5(category_identity_id || '|' || lower(label)), 1, 20) AS generic_id,
  'auto-' || substr(md5(category_identity_id || '|' || lower(label)), 1, 20) AS slug
FROM cleaned;

CREATE INDEX ON _auto_generic_labels (identity_id);
CREATE INDEX ON _auto_generic_labels (generic_id);

INSERT INTO "GenericProduct" (id, "categoryIdentityId", slug, name, keywords, "sortOrder", active, "createdAt", "updatedAt")
SELECT DISTINCT generic_id, category_identity_id, slug, label, '[]', 900, true, NOW(), NOW()
FROM _auto_generic_labels
ON CONFLICT DO NOTHING;

UPDATE "ProductIdentity" pi
SET "genericProductId" = labels.generic_id, "updatedAt"=NOW()
FROM _auto_generic_labels labels
WHERE pi.id=labels.identity_id;

-- Align country-local category rows with the concrete generic's category.
UPDATE "Product" p
SET "categoryId"=target.id, "updatedAt"=NOW()
FROM "ProductIdentity" pi
JOIN "GenericProduct" gp ON gp.id=pi."genericProductId"
JOIN "Category" target ON target."canonicalCategoryId"=gp."categoryIdentityId"
WHERE p."canonicalProductId"=pi.id
  AND target."countryId"=p."countryId"
  AND p."categoryId"<>target.id;

