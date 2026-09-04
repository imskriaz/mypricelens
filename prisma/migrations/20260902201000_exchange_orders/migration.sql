CREATE TABLE "ExchangeOrder" (
  "id" TEXT NOT NULL,
  "offerId" TEXT NOT NULL,
  "bidId" TEXT NOT NULL,
  "producerId" TEXT NOT NULL,
  "buyerId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'MATCHED',
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ExchangeOrder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ExchangeOrder_offerId_key" UNIQUE ("offerId"),
  CONSTRAINT "ExchangeOrder_bidId_key" UNIQUE ("bidId"),
  CONSTRAINT "ExchangeOrder_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "ProducerOffer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ExchangeOrder_bidId_fkey" FOREIGN KEY ("bidId") REFERENCES "ProducerBid"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ExchangeOrder_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ExchangeOrder_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ExchangeOrder_producerId_status_createdAt_idx" ON "ExchangeOrder"("producerId", "status", "createdAt");
CREATE INDEX "ExchangeOrder_buyerId_status_createdAt_idx" ON "ExchangeOrder"("buyerId", "status", "createdAt");
