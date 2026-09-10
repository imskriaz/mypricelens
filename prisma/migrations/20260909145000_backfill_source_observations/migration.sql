-- Sources written before append-only observations existed still have a
-- complete current provider projection. Backfill one clearly marked legacy
-- observation per source so every captured item has an audit row. Future
-- fetches append richer provider payloads through the importer.
INSERT INTO "ListingSourceObservation" (
  "id", "sourceId", "harvestAttemptId", "observedAt", "matchKey",
  "shopProductName", "url", "canonicalUrl", "price", "inStock", "imageUrl",
  "unit", "brand", "category", "description", "sku", "barcode",
  "availabilityEvidence", "rawMeta", "sourceKind", "locatorType", "itemLocator", "createdAt"
)
SELECT
  md5('legacy-source-observation:' || source."id"),
  source."id",
  source."harvestAttemptId",
  COALESCE(source."lastFetchedAt", source."lastSeenAt", source."createdAt"),
  COALESCE(listing."matchKey", source."sourceKey"),
  COALESCE(source."candidateName", source."canonicalUrl"),
  source."url",
  source."canonicalUrl",
  source."candidatePrice",
  COALESCE(source."candidateInStock", false),
  source."candidateImageUrl",
  source."candidateUnit",
  source."candidateBrand",
  NULL,
  NULL,
  NULL,
  NULL,
  'legacy-current-projection',
  CASE
    WHEN source."candidateMeta" IS NULL THEN NULL
    ELSE jsonb_build_object('legacyCandidateMeta', source."candidateMeta")
  END,
  source."kind",
  source."locatorType",
  source."itemLocator",
  COALESCE(source."lastFetchedAt", source."lastSeenAt", source."createdAt")
FROM "ListingSource" source
LEFT JOIN "Listing" listing ON listing."id"=source."listingId"
WHERE source."candidatePrice" IS NOT NULL
  AND source."candidatePrice" > 0
  AND source."candidatePrice" <= 100000000
  AND NOT EXISTS (
    SELECT 1 FROM "ListingSourceObservation" existing
    WHERE existing."sourceId"=source."id"
  );
