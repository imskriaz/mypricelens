CREATE TABLE "CommunityPost" (
  "id" TEXT NOT NULL,
  "countryId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'VISIBLE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CommunityPost_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ActivityComment" (
  "id" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'VISIBLE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ActivityComment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ActivityReaction" (
  "id" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'LIKE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ActivityReaction_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CommunityPost_countryId_status_createdAt_idx" ON "CommunityPost"("countryId", "status", "createdAt");
CREATE INDEX "CommunityPost_userId_createdAt_idx" ON "CommunityPost"("userId", "createdAt");
CREATE INDEX "ActivityComment_targetType_targetId_status_createdAt_idx" ON "ActivityComment"("targetType", "targetId", "status", "createdAt");
CREATE INDEX "ActivityComment_userId_createdAt_idx" ON "ActivityComment"("userId", "createdAt");
CREATE UNIQUE INDEX "ActivityReaction_targetType_targetId_userId_key" ON "ActivityReaction"("targetType", "targetId", "userId");
CREATE INDEX "ActivityReaction_targetType_targetId_kind_idx" ON "ActivityReaction"("targetType", "targetId", "kind");
CREATE INDEX "ActivityReaction_userId_createdAt_idx" ON "ActivityReaction"("userId", "createdAt");

ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_countryId_fkey" FOREIGN KEY ("countryId") REFERENCES "Country"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActivityComment" ADD CONSTRAINT "ActivityComment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActivityReaction" ADD CONSTRAINT "ActivityReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
