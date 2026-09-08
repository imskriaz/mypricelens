-- Cross-country comparison conversion snapshots. Native provider prices are
-- not changed by this table.
CREATE TABLE "ExchangeRateSnapshot" (
    "id" TEXT NOT NULL,
    "baseCurrency" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "rates" JSONB NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExchangeRateSnapshot_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ExchangeRateSnapshot_baseCurrency_observedAt_idx"
    ON "ExchangeRateSnapshot"("baseCurrency", "observedAt");
