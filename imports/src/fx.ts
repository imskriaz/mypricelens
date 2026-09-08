import { db } from "./db";
import { withImportLease, type ImportLease } from "./lease";

const SOURCE_URL = "https://open.er-api.com/v6/latest/USD";
const SOURCE = "ExchangeRate-API Open Access";
const REQUIRED = ["USD", "BDT", "INR", "NPR", "PKR", "LKR"] as const;

type Payload = {
  result?: string;
  time_last_update_unix?: number;
  rates?: Record<string, unknown>;
};

export async function refreshExchangeRates(lease?: ImportLease) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  let response: Response;
  try {
    response = await fetch(SOURCE_URL, { signal: controller.signal, headers: { accept: "application/json" }, redirect: "error" });
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) throw new Error(`Exchange-rate provider returned HTTP ${response.status}`);
  const payload = await response.json() as Payload;
  if (payload.result !== "success" || !payload.rates || typeof payload.rates !== "object") throw new Error("Exchange-rate provider returned an invalid response");
  const rates: Record<string, number> = {};
  for (const currency of REQUIRED) {
    const value = currency === "USD" ? 1 : payload.rates[currency];
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) throw new Error(`Exchange-rate provider omitted ${currency}`);
    rates[currency] = value;
  }
  const observedAt = payload.time_last_update_unix ? new Date(payload.time_last_update_unix * 1000) : new Date();
  if (Number.isNaN(observedAt.getTime())) throw new Error("Exchange-rate provider returned an invalid update time");
  return withImportLease(lease, async (tx) => tx.exchangeRateSnapshot.create({
    data: { baseCurrency: "USD", source: SOURCE, sourceUrl: SOURCE_URL, rates, observedAt },
  }));
}

export const exchangeRateSource = { source: SOURCE, url: SOURCE_URL, requiredCurrencies: REQUIRED };
