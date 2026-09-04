-- A shop can only have one ownership claim under review at a time. Preserve
-- the earliest pending claim if historical data contains duplicates.
WITH ranked AS (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "shopId" ORDER BY "createdAt", "id") AS position
  FROM "ShopClaim"
  WHERE "status" = 'PENDING'
)
UPDATE "ShopClaim" AS claim
SET "status" = 'REJECTED',
    "note" = COALESCE(claim."note", 'Automatically rejected because another claim was submitted first.'),
    "updatedAt" = CURRENT_TIMESTAMP
FROM ranked
WHERE claim."id" = ranked."id" AND ranked.position > 1;

CREATE UNIQUE INDEX "ShopClaim_one_pending_per_shop_key"
ON "ShopClaim"("shopId")
WHERE "status" = 'PENDING';
