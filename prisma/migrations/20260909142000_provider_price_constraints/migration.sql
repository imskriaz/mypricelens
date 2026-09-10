-- Provider prices must be usable monetary observations. The upper bound is a
-- deliberately generous guard against parser mistakes such as treating an ID
-- or minor-unit integer as a retail price.
ALTER TABLE "PriceRecord"
  ADD CONSTRAINT "PriceRecord_price_valid"
  CHECK ("price" > 0 AND "price" <= 100000000);

ALTER TABLE "ListingSource"
  ADD CONSTRAINT "ListingSource_candidatePrice_valid"
  CHECK ("candidatePrice" IS NULL OR ("candidatePrice" > 0 AND "candidatePrice" <= 100000000));

ALTER TABLE "ListingSourceObservation"
  ADD CONSTRAINT "ListingSourceObservation_price_valid"
  CHECK ("price" > 0 AND "price" <= 100000000);
