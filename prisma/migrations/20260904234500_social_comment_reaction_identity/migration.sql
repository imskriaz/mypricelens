-- Reactions use the same accountable-user/public-actor model as comments.
-- Linked business identities are portable across country feeds; ownership is
-- revalidated by the application on every write.
ALTER TABLE "ActivityReaction"
  ADD COLUMN "actorType" TEXT NOT NULL DEFAULT 'USER',
  ADD COLUMN "actorShopId" TEXT,
  ADD COLUMN "actorProviderId" TEXT;

ALTER TABLE "ActivityReaction"
  ADD CONSTRAINT "ActivityReaction_actorShopId_fkey"
  FOREIGN KEY ("actorShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ActivityReaction_actorProviderId_fkey"
  FOREIGN KEY ("actorProviderId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ActivityReaction_actor_shape_check" CHECK (
    ("actorType" = 'USER' AND "actorShopId" IS NULL AND "actorProviderId" IS NULL) OR
    ("actorType" = 'SHOP' AND "actorShopId" IS NOT NULL AND "actorProviderId" IS NULL) OR
    ("actorType" = 'PROVIDER' AND "actorShopId" IS NULL AND "actorProviderId" IS NOT NULL)
  );

CREATE INDEX "ActivityReaction_actorShopId_createdAt_idx" ON "ActivityReaction"("actorShopId", "createdAt");
CREATE INDEX "ActivityReaction_actorProviderId_createdAt_idx" ON "ActivityReaction"("actorProviderId", "createdAt");
