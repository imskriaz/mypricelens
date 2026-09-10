-- Keep the newest active singleton job and retain older rows as cancelled
-- history. This repairs queues created before the invariant was enforced.
WITH ranked AS (
  SELECT "id",
    ROW_NUMBER() OVER (
      PARTITION BY "shopId", "operation"
      ORDER BY CASE WHEN "status"='RUNNING' THEN 0 ELSE 1 END, "updatedAt" DESC, "id" DESC
    ) AS row_number
  FROM "ImportJob"
  WHERE "status" IN ('QUEUED','RUNNING')
    AND "operation" IN ('CATALOG_DISCOVERY','PRICE_REFRESH','FX_REFRESH','IMAGE_AUDIT','ARTICLE_HARVEST')
)
UPDATE "ImportJob" job
SET "status"='CANCELLED', "finishedAt"=COALESCE(job."finishedAt", CURRENT_TIMESTAMP),
    "lockedBy"=NULL, "leaseToken"=NULL, "lockedAt"=NULL, "heartbeatAt"=NULL,
    "error"=COALESCE(job."error", 'Superseded duplicate singleton job'), "updatedAt"=CURRENT_TIMESTAMP
FROM ranked
WHERE job."id"=ranked."id" AND ranked.row_number > 1;

CREATE UNIQUE INDEX "ImportJob_one_active_singleton_per_shop"
ON "ImportJob"("shopId", "operation")
WHERE "status" IN ('QUEUED','RUNNING')
  AND "operation" IN ('CATALOG_DISCOVERY','PRICE_REFRESH','FX_REFRESH','IMAGE_AUDIT','ARTICLE_HARVEST');
