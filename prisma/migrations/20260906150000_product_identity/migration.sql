CREATE TABLE "ProductIdentity" (
  "id" TEXT NOT NULL,
  "canonicalKey" TEXT NOT NULL,
  "canonicalName" TEXT NOT NULL,
  "canonicalBrand" TEXT,
  "canonicalUnit" TEXT,
  "mergeStatus" TEXT NOT NULL DEFAULT 'UNREVIEWED',
  "mergeMethod" TEXT NOT NULL DEFAULT 'RULE',
  "confidence" DOUBLE PRECISION,
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "countryId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductIdentity_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProductIdentity_canonicalKey_key" ON "ProductIdentity"("canonicalKey");
CREATE INDEX "ProductIdentity_canonicalName_canonicalBrand_canonicalUnit_idx" ON "ProductIdentity"("canonicalName", "canonicalBrand", "canonicalUnit");
CREATE INDEX "ProductIdentity_mergeStatus_confidence_idx" ON "ProductIdentity"("mergeStatus", "confidence");
INSERT INTO "ProductIdentity" ("id", "canonicalKey", "canonicalName", "canonicalBrand", "canonicalUnit", "countryId")
SELECT 'pi_' || md5(p."id"), 'legacy:' || p."id", p."name", p."brand", p."unit", p."countryId" FROM "Product" p;
ALTER TABLE "Product" ADD COLUMN "canonicalProductId" TEXT;
UPDATE "Product" p SET "canonicalProductId" = 'pi_' || md5(p."id");
CREATE INDEX "Product_canonicalProductId_countryId_status_idx" ON "Product"("canonicalProductId", "countryId", "status");
ALTER TABLE "Product" ADD CONSTRAINT "Product_canonicalProductId_fkey" FOREIGN KEY ("canonicalProductId") REFERENCES "ProductIdentity"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ProductIdentity" ADD CONSTRAINT "ProductIdentity_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "Country"("id") ON DELETE SET NULL ON UPDATE CASCADE;
