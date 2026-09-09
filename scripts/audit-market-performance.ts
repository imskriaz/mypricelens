// Offline behavior/performance regression comparison against the market engine
// immediately before the shared-shell caching milestone.
// Run from the repository root: npx tsx scripts/audit-market-performance.ts
// Requires local Git history containing f24b487; no database or network is used.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import vm from "node:vm";
import ts from "typescript";

const BASELINE = "f24b487";
const now = Date.UTC(2026, 8, 6, 12);
class FixedDate extends Date {
  constructor(value?: string | number) { super(value ?? now); }
  static now() { return now; }
}
const dayKey = (date: Date) => date.toISOString().slice(0, 10);
const axis = Array.from({ length: 30 }, (_, i) => dayKey(new Date(now - (29 - i) * 86400000)));
const shops = [0, 1, 2].map((i) => ({
  id: `s${i}`, slug: `shop-${i}`, name: `Shop ${i}`, color: "blue",
  deliveryMode: ["FREE", "FIXED", "PER_KG"][i], deliveryAmount: 15,
  deliveryMinOrder: null, deliveryFreeOver: 200, deliveryNote: null,
}));
const products = Array.from({ length: 80 }, (_, i) => ({
  id: `p${i}`, slug: `product-${i}`, name: `Product ${i}`, brand: i % 2 ? "A" : "B",
  unit: i % 2 ? "1 kg" : "500 g", status: i % 11 ? "ACTIVE" : "PENDING", origin: "PROVIDER",
  categorySlug: i % 2 ? "food" : "goods", subSlug: i % 3 ? null : "rice",
  categoryName: i % 2 ? "Food" : "Goods", subName: i % 3 ? null : "Rice",
  leafSlug: i % 2 ? "food" : "goods",
  listings: i % 7 ? shops.map((shop, j) => ({
    listingId: `l${i}-${j}`, productId: `p${i}`, shop, days: axis.slice(i % 3),
    series: new Map(axis.slice(i % 3).map((day, k) => [day, {
      price: 10 + i * 2 + j + (k % 4), inStock: (i + j) % 3 !== 0,
    }])),
  })) : [],
}));
const reports = Array.from({ length: 8000 }, (_, i) => ({
  id: `r${i}`, productId: `p${i % 80}`, userId: `u${i % 19}`, price: 10 + (i % 6),
  createdAt: new Date(now - (i % 35) * 86400000 - (i % 3) * 1000),
  userName: "Reporter", shopId: null, channel: "ONLINE", storeName: null, location: null, note: null,
})).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
const reportsByProduct = new Map<string, typeof reports>();
for (const report of reports) {
  if (!reportsByProduct.has(report.productId)) reportsByProduct.set(report.productId, []);
  reportsByProduct.get(report.productId)!.push(report);
}
const fixture = { products, reports, reportsByProduct, shops, axis, viewsByProduct: new Map() };
const country = { id: "bd", currencySymbol: "T", currency: "BDT" };

function load(source: string) {
  const db = {
    siteConfig: { findUnique: async () => null },
    userReport: { findMany: async () => reports },
    contentReport: { findMany: async () => [] },
    product: {
      findFirst: async ({ where }: any) => {
        const product = products.find((row) => row.slug === where.slug && row.status !== "HIDDEN");
        return product ? { id: product.id, categoryId: product.leafSlug } : null;
      },
      findMany: async ({ where }: any) => products
        .filter((row) => row.status === "ACTIVE" && row.leafSlug === where.categoryId && row.id !== where.id?.not)
        .map((row) => ({ id: row.id })),
    },
    productMetric: { findUnique: async () => null },
    favorite: {
      findMany: async () => [{ userId: "viewer", targetPrice: 20 }, { userId: "other", targetPrice: null }],
      count: async () => 2,
      findUnique: async () => ({ targetPrice: 20 }),
    },
    categoryMeta: { findFirst: async () => null },
  };
  const mocks: Record<string, unknown> = {
    // This audit runs outside a server render and measures aggregation, not
    // React's request-scoped memoization (which is inactive in that context).
    react: { cache: (fn: unknown) => fn },
    "./db": { db },
    "./format": { dayKey, addDays: (date: Date, days: number) => new Date(date.getTime() + days * 86400000) },
    "./cache": { cache: async (_key: string, fn: () => Promise<unknown>) => fn(), invalidateCachePrefix: () => {} },
    "./units": { fmtUnitPrice: (price: number, unit: string, symbol: string) => `${symbol}${price}/${unit}` },
    "./price-provenance": { PUBLISHED_PRICE_SOURCES: ["PROVIDER"], isPublishedPriceFresh: () => true },
  };
  const context = {
    exports: {} as Record<string, (...args: any[]) => Promise<any>>,
    require: (key: string) => {
      assert.ok(key in mocks, `Unexpected module dependency: ${key}`);
      return mocks[key];
    },
    Date: FixedDate, fixture,
  };
  vm.createContext(context);
  // Replace the database loader with a preloaded country fixture. Timing covers
  // warm aggregation/filtering only, excluding DB I/O and cache/index creation.
  vm.runInContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText + "\nloadCountryData = async () => fixture;", context);
  return context.exports;
}

const before = load(execFileSync("git", ["show", `${BASELINE}:src/lib/market.ts`], { encoding: "utf8" }));
const after = load(readFileSync("src/lib/market.ts", "utf8"));
const filters = [
  {}, { q: "product 1" }, { category: "food", brand: "A" }, { sub: "rice", unit: "1 kg" },
  { shop: "shop-1", minPrice: 40, maxPrice: 120 }, { inStock: true, hasCommunity: true }, { page: 2, perPage: 7 },
];
const compare = (a: unknown, b: unknown) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));

async function timedBatch(engine: typeof before) {
  const start = performance.now();
  for (const filter of filters) await engine.getProductCards(country, { sort: "popular", ...filter }, 30);
  return performance.now() - start;
}
function median(values: number[]) {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.floor(ordered.length / 2)];
}

async function main() {
  let cases = 0;
  for (const sort of [undefined, "price-asc", "price-desc", "drop", "rise", "name", "community", "popular"]) {
    for (const filter of filters) {
      for (const window of [1, 7, 30]) {
        const query = { sort, ...filter };
        compare(await before.getProductCards(country, query, window), await after.getProductCards(country, query, window));
        cases++;
      }
    }
  }
  for (const slugs of [[], ["product-1"], ["product-1", "product-2", "product-7"], ["product-1", "product-1", "missing"]]) {
    compare(await before.getCartSummary(country, slugs), await after.getCartSummary(country, slugs));
    cases++;
  }
  for (const viewer of [undefined, "viewer"]) {
    compare(await before.getProductDetail(country, "product-1", 30, viewer), await after.getProductDetail(country, "product-1", 30, viewer));
    cases++;
  }
  console.log(`PASS: ${cases} output comparisons against ${BASELINE}; 80 products and 8,000 reports.`);
  console.log("Covered sorting, filters, consensus windows, cart duplicates/missing products, and guest/viewer details.");

  for (let i = 0; i < 5; i++) { await timedBatch(before); await timedBatch(after); }
  const beforeTimes: number[] = [], afterTimes: number[] = [];
  for (let i = 0; i < 21; i++) {
    // Alternate order to reduce drift from warmup and concurrent machine load.
    if (i % 2) { afterTimes.push(await timedBatch(after)); beforeTimes.push(await timedBatch(before)); }
    else { beforeTimes.push(await timedBatch(before)); afterTimes.push(await timedBatch(after)); }
  }
  const baselineMs = median(beforeTimes), currentMs = median(afterTimes);
  console.log(`Synthetic warm median, 21 batches of 7 filters: baseline ${baselineMs.toFixed(2)} ms; current ${currentMs.toFixed(2)} ms (${(baselineMs / currentMs).toFixed(2)}x).`);
  console.log("Timing covers in-memory aggregation only; it does not measure database latency, cache loading, browser speed, or production throughput. No timing threshold is enforced.");
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
