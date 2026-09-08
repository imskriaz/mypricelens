ALTER TABLE "PriceChangeLog"
  ADD COLUMN "driveFileId" TEXT,
  ADD COLUMN "driveWebViewLink" TEXT,
  ADD COLUMN "driveUploadedAt" TIMESTAMP(3),
  ADD COLUMN "driveError" TEXT;

CREATE INDEX "PriceChangeLog_driveFileId_idx" ON "PriceChangeLog"("driveFileId");
