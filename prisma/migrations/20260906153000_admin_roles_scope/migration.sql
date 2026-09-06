CREATE TABLE "AdminCountry" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "countryId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'ADMIN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AdminCountry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdminCountry_userId_countryId_key" ON "AdminCountry"("userId", "countryId");
CREATE INDEX "AdminCountry_countryId_idx" ON "AdminCountry"("countryId");
ALTER TABLE "AdminCountry" ADD CONSTRAINT "AdminCountry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AdminCountry" ADD CONSTRAINT "AdminCountry_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "Country"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- The seeded local operator is the initial global super admin.
UPDATE "User" SET "role" = 'SUPER_ADMIN', "roles" = '["USER","SUPER_ADMIN","SHOP_OWNER","PRODUCER"]' WHERE "email" = 'admin@domain.com';
