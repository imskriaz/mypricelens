-- Users may publish as themselves, an owned shop, or an approved claimed
-- provider. The account remains the accountable author behind every row.
ALTER TABLE "CommunityPost"
  ADD COLUMN "actorType" TEXT NOT NULL DEFAULT 'USER',
  ADD COLUMN "actorShopId" TEXT,
  ADD COLUMN "actorProviderId" TEXT;

ALTER TABLE "ActivityComment"
  ADD COLUMN "actorType" TEXT NOT NULL DEFAULT 'USER',
  ADD COLUMN "actorShopId" TEXT,
  ADD COLUMN "actorProviderId" TEXT;

ALTER TABLE "Comment"
  ADD COLUMN "actorType" TEXT NOT NULL DEFAULT 'USER',
  ADD COLUMN "actorShopId" TEXT,
  ADD COLUMN "actorProviderId" TEXT;

ALTER TABLE "CommunityPost"
  ADD CONSTRAINT "CommunityPost_actorShopId_fkey"
  FOREIGN KEY ("actorShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CommunityPost_actorProviderId_fkey"
  FOREIGN KEY ("actorProviderId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CommunityPost_actor_shape_check" CHECK (
    ("actorType" = 'USER' AND "actorShopId" IS NULL AND "actorProviderId" IS NULL) OR
    ("actorType" = 'SHOP' AND "actorShopId" IS NOT NULL AND "actorProviderId" IS NULL) OR
    ("actorType" = 'PROVIDER' AND "actorShopId" IS NULL AND "actorProviderId" IS NOT NULL)
  );

ALTER TABLE "ActivityComment"
  ADD CONSTRAINT "ActivityComment_actorShopId_fkey"
  FOREIGN KEY ("actorShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ActivityComment_actorProviderId_fkey"
  FOREIGN KEY ("actorProviderId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ActivityComment_actor_shape_check" CHECK (
    ("actorType" = 'USER' AND "actorShopId" IS NULL AND "actorProviderId" IS NULL) OR
    ("actorType" = 'SHOP' AND "actorShopId" IS NOT NULL AND "actorProviderId" IS NULL) OR
    ("actorType" = 'PROVIDER' AND "actorShopId" IS NULL AND "actorProviderId" IS NOT NULL)
  );

ALTER TABLE "Comment"
  ADD CONSTRAINT "Comment_actorShopId_fkey"
  FOREIGN KEY ("actorShopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Comment_actorProviderId_fkey"
  FOREIGN KEY ("actorProviderId") REFERENCES "Provider"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Comment_actor_shape_check" CHECK (
    ("actorType" = 'USER' AND "actorShopId" IS NULL AND "actorProviderId" IS NULL) OR
    ("actorType" = 'SHOP' AND "actorShopId" IS NOT NULL AND "actorProviderId" IS NULL) OR
    ("actorType" = 'PROVIDER' AND "actorShopId" IS NULL AND "actorProviderId" IS NOT NULL)
  );

CREATE INDEX "CommunityPost_actorShopId_createdAt_idx" ON "CommunityPost"("actorShopId", "createdAt");
CREATE INDEX "CommunityPost_actorProviderId_createdAt_idx" ON "CommunityPost"("actorProviderId", "createdAt");
CREATE INDEX "ActivityComment_actorShopId_createdAt_idx" ON "ActivityComment"("actorShopId", "createdAt");
CREATE INDEX "ActivityComment_actorProviderId_createdAt_idx" ON "ActivityComment"("actorProviderId", "createdAt");
CREATE INDEX "Comment_actorShopId_createdAt_idx" ON "Comment"("actorShopId", "createdAt");
CREATE INDEX "Comment_actorProviderId_createdAt_idx" ON "Comment"("actorProviderId", "createdAt");

DROP INDEX "ActivityReaction_targetType_targetId_userId_key";
CREATE UNIQUE INDEX "ActivityReaction_targetType_targetId_userId_kind_key"
  ON "ActivityReaction"("targetType", "targetId", "userId", "kind");
