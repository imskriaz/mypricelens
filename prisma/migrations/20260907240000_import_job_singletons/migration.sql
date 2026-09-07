-- Keep one active control-plane job per shop/operation. Partner pushes and
-- previews are intentionally non-singleton because each carries a distinct
-- payload; all other operations are safe to coalesce under concurrent cron
-- and admin requests.
DROP INDEX IF EXISTS "ImportJob_one_active_per_shop_operation";
CREATE UNIQUE INDEX "ImportJob_one_active_per_shop_operation"
ON "ImportJob"("shopId", "operation")
WHERE "status" IN ('QUEUED', 'RUNNING')
  AND "operation" NOT IN ('PARTNER_PRICE_PUSH', 'PREVIEW');
