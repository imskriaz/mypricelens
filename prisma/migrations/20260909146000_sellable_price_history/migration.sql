-- PriceRecord is the published supplier-price timeline. Availability changes
-- are retained in Listing and ListingSourceObservation, while an unavailable
-- provider amount must never become a price snapshot.
DELETE FROM "PriceRecord"
WHERE "inStock" = false;

ALTER TABLE "PriceRecord"
  ADD CONSTRAINT "PriceRecord_inStock_sellable_check"
  CHECK ("inStock" = true);
