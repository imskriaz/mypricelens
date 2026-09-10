-- Keep every provider observation, but converge exact product rows when the
-- normalized item name and unit are identical. Provider brand metadata is not
-- part of this fingerprint because shops frequently emit vendor/legal names
-- instead of the consumer brand (e.g. Akij vs Akij food & beverage).

-- Historical runs could have recorded a sellable snapshot in an attempt that
-- also observed the listing as unavailable. Remove those stale snapshots;
-- immutable ListingSourceObservation rows remain the audit record.
DELETE FROM "PriceRecord" pr
WHERE EXISTS (
  SELECT 1
  FROM "ListingSourceObservation" o
  JOIN "ListingSource" ls ON ls.id = o."sourceId"
  WHERE ls."listingId" = pr."listingId"
    AND o."harvestAttemptId" IS NOT NULL
    AND o."harvestAttemptId" = pr."harvestAttemptId"
    AND o."inStock" = false
);

CREATE TEMP TABLE _exact_identity_map ON COMMIT DROP AS
WITH ranked AS (
  SELECT
    pi.id,
    MIN(pi.id) OVER (
      PARTITION BY
        lower(regexp_replace(pi."canonicalName", '[^a-zA-Z0-9]+', '', 'g')),
        lower(regexp_replace(COALESCE(pi."canonicalUnit", ''), '\\s+', '', 'g'))
    ) AS survivor_id
  FROM "ProductIdentity" pi
  WHERE EXISTS (SELECT 1 FROM "Product" p WHERE p."canonicalProductId" = pi.id)
)
SELECT id AS old_id, survivor_id FROM ranked;

CREATE INDEX ON _exact_identity_map (old_id);
CREATE INDEX ON _exact_identity_map (survivor_id);

-- Pick one country-local row per converged identity. Prefer a specifically
-- classified category over the broad fallback so reconciliation cannot undo
-- taxonomy corrections.
CREATE TEMP TABLE _exact_product_map ON COMMIT DROP AS
WITH candidates AS (
  SELECT
    p.id,
    p."countryId",
    im.survivor_id,
    ROW_NUMBER() OVER (
      PARTITION BY p."countryId", im.survivor_id
      ORDER BY
        CASE WHEN c.slug IN ('general-merchandise', 'uncategorized') THEN 1 ELSE 0 END,
        p."createdAt", p.id
    ) AS rn
  FROM "Product" p
  JOIN _exact_identity_map im ON im.old_id = p."canonicalProductId"
  JOIN "Category" c ON c.id = p."categoryId"
)
SELECT id AS old_id,
       MIN(id) FILTER (WHERE rn = 1) OVER (PARTITION BY "countryId", survivor_id) AS survivor_id
FROM candidates;

CREATE INDEX ON _exact_product_map (old_id);
CREATE INDEX ON _exact_product_map (survivor_id);

-- Move all dependent rows before deleting duplicate exact-product rows.
UPDATE "Listing" l
SET "productId" = pm.survivor_id
FROM _exact_product_map pm
WHERE l."productId" = pm.old_id AND pm.old_id <> pm.survivor_id;

UPDATE "ListingSource" ls
SET "productId" = pm.survivor_id
FROM _exact_product_map pm
WHERE ls."productId" = pm.old_id AND pm.old_id <> pm.survivor_id;

UPDATE "UserReport" r
SET "productId" = pm.survivor_id
FROM _exact_product_map pm
WHERE r."productId" = pm.old_id AND pm.old_id <> pm.survivor_id;

UPDATE "Comment" r
SET "productId" = pm.survivor_id
FROM _exact_product_map pm
WHERE r."productId" = pm.old_id AND pm.old_id <> pm.survivor_id;

UPDATE "Notification" n
SET "productId" = pm.survivor_id
FROM _exact_product_map pm
WHERE n."productId" = pm.old_id AND pm.old_id <> pm.survivor_id;

UPDATE "ProducerOffer" o
SET "productId" = pm.survivor_id
FROM _exact_product_map pm
WHERE o."productId" = pm.old_id AND pm.old_id <> pm.survivor_id;

-- Resolve one-to-one / compound-unique relations deterministically.
DELETE FROM "ProductMetric" m
USING _exact_product_map pm
WHERE m."productId" = pm.old_id AND pm.old_id <> pm.survivor_id
  AND EXISTS (SELECT 1 FROM "ProductMetric" keep WHERE keep."productId" = pm.survivor_id);
UPDATE "ProductMetric" m
SET "productId" = pm.survivor_id
FROM _exact_product_map pm
WHERE m."productId" = pm.old_id AND pm.old_id <> pm.survivor_id;

DELETE FROM "Favorite" f
USING _exact_product_map pm
WHERE f."productId" = pm.old_id AND pm.old_id <> pm.survivor_id
  AND EXISTS (
    SELECT 1 FROM "Favorite" keep
    WHERE keep."userId" = f."userId" AND keep."productId" = pm.survivor_id
  );
UPDATE "Favorite" f
SET "productId" = pm.survivor_id
FROM _exact_product_map pm
WHERE f."productId" = pm.old_id AND pm.old_id <> pm.survivor_id;

DELETE FROM "Product" p
USING _exact_product_map pm
WHERE p.id = pm.old_id AND pm.old_id <> pm.survivor_id;

-- ProductFeature belongs to the global identity. Keep one row for duplicate
-- feature keys and move the rest to the surviving identity.
DELETE FROM "ProductFeature" f
USING _exact_identity_map im
WHERE f."productIdentityId" = im.old_id AND im.old_id <> im.survivor_id
  AND EXISTS (
    SELECT 1 FROM "ProductFeature" keep
    WHERE keep."productIdentityId" = im.survivor_id
      AND keep.key = f.key
      AND keep."normalizedValue" = f."normalizedValue"
  );
UPDATE "ProductFeature" f
SET "productIdentityId" = im.survivor_id
FROM _exact_identity_map im
WHERE f."productIdentityId" = im.old_id AND im.old_id <> im.survivor_id;

UPDATE "ProductIdentity" pi
SET "genericProductId" = COALESCE(keep."genericProductId", pi."genericProductId")
FROM _exact_identity_map im
JOIN "ProductIdentity" keep ON keep.id = im.survivor_id
WHERE pi.id = im.old_id AND im.old_id <> im.survivor_id;

DELETE FROM "ProductIdentity" pi
USING _exact_identity_map im
WHERE pi.id = im.old_id AND im.old_id <> im.survivor_id;

