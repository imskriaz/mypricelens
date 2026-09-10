-- A provider-backed real-world product may have one localized catalog row in
-- each country, but never multiple rows for the same country and identity.
CREATE UNIQUE INDEX "Product_countryId_canonicalProductId_key"
ON "Product"("countryId", "canonicalProductId");
