DROP INDEX "ImportJob_one_active_per_shop_operation";
CREATE UNIQUE INDEX "ImportJob_one_active_per_shop_operation"
ON "ImportJob"("shopId", "operation")
WHERE "status" IN ('QUEUED', 'RUNNING') AND "operation" IN ('PRICE_REFRESH', 'CATALOG_DISCOVERY');
