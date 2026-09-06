-- CreateTable
CREATE TABLE "OfferConversation" (
    "id" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "buyerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OfferConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfferMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OfferMessage_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "OfferConversation_offerId_buyerId_key" ON "OfferConversation"("offerId", "buyerId");
CREATE INDEX "OfferConversation_buyerId_updatedAt_idx" ON "OfferConversation"("buyerId", "updatedAt");
CREATE INDEX "OfferConversation_offerId_updatedAt_idx" ON "OfferConversation"("offerId", "updatedAt");
CREATE INDEX "OfferMessage_conversationId_createdAt_idx" ON "OfferMessage"("conversationId", "createdAt");
CREATE INDEX "OfferMessage_authorId_readAt_idx" ON "OfferMessage"("authorId", "readAt");

-- Foreign keys
ALTER TABLE "OfferConversation" ADD CONSTRAINT "OfferConversation_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "ProducerOffer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OfferConversation" ADD CONSTRAINT "OfferConversation_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OfferMessage" ADD CONSTRAINT "OfferMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "OfferConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OfferMessage" ADD CONSTRAINT "OfferMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
