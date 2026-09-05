-- AlterTable
ALTER TABLE "LoginCode" ADD COLUMN     "channel" TEXT NOT NULL DEFAULT 'EMAIL';

-- CreateTable
CREATE TABLE "AuthAttempt" (
    "id" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuthAttempt_subject_createdAt_idx" ON "AuthAttempt"("subject", "createdAt");
