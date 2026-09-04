CREATE TABLE "ServiceRequestMessage" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ServiceRequestMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ServiceRequestMessage_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ServiceRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ServiceRequestMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ServiceRequestMessage_requestId_createdAt_idx" ON "ServiceRequestMessage"("requestId", "createdAt");
CREATE INDEX "ServiceRequestMessage_authorId_createdAt_idx" ON "ServiceRequestMessage"("authorId", "createdAt");
