-- Exact product identity is country-neutral and independent of inconsistent
-- provider brand metadata. A checksum-valid barcode remains source evidence;
-- it cannot be the primary key because several feeds reuse barcode values.
UPDATE "ProductIdentity"
SET "canonicalKey"='product:v3:' || md5(
  lower(regexp_replace("canonicalName", '[^[:alnum:]]+', '', 'g')) || '|' || COALESCE("canonicalUnit", 'unit-unknown')
), "updatedAt"=NOW();

ALTER TABLE "ProductIdentity" ALTER COLUMN "genericProductId" SET NOT NULL;

