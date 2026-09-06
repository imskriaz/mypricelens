CREATE TABLE "HarvestDefinition" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "adapterKey" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "strategy" TEXT NOT NULL DEFAULT 'HTTP',
    "config" TEXT NOT NULL DEFAULT '{}',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HarvestDefinition_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "HarvestDefinition_key_key" ON "HarvestDefinition"("key");
CREATE INDEX "HarvestDefinition_adapterKey_enabled_idx" ON "HarvestDefinition"("adapterKey", "enabled");
ALTER TABLE "Shop" ADD COLUMN "harvestDefinitionId" TEXT;
CREATE INDEX "Shop_harvestDefinitionId_status_idx" ON "Shop"("harvestDefinitionId", "status");
ALTER TABLE "Shop" ADD CONSTRAINT "Shop_harvestDefinitionId_fkey" FOREIGN KEY ("harvestDefinitionId") REFERENCES "HarvestDefinition"("id") ON DELETE SET NULL ON UPDATE CASCADE;
