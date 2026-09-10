// Sync engine — provider price snapshot ingestion with DETERMINISTIC matching.
// Adapter modes:
//   simulation : admin-only test data. Records are tagged SIMULATION, excluded
//                from public price reads, and never trigger customer alerts.
//   live       : fetches the provider page using its configured mapping. Missing
//                or invalid mappings fail honestly instead of falling back.
import { db } from "./db";
import { dayKey } from "./format";
import { isPublishedPriceSource, PUBLISHED_PRICE_SOURCES } from "./price-provenance";
import { getSiteConfig } from "./config";
import { notifyPriceChange, notifyTargetHit, notifyWeeklyDigest } from "./notify";
import { checkImageSrc, describeCheck } from "./images";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { persistListingSource } from "./core/inventory";
import { nextScheduledRun } from "./core/schedule";
import { classifyIncoming, loadMetaMap } from "./meta-map";
import {
  classifyHarvestFailure,
  harvestProvider,
  type HarvestedItem,
  type KnownListingTarget,
} from "./harvest";
import type { ImportOperation } from "./contracts";
import { assertImportLease, withImportLease, type ImportLease } from "./lease";

export type SyncOutcome = {
  runId: string;
  shopId: string;
  shopName: string;
  status: string;
  itemsFound: number;
  itemsMatched: number;
  itemsUpdated: number;
  itemsNew: number;
  newProducts: number;
  errorsCount: number;
  durationMs: number;
  message: string;
  mode: "live" | "simulation";
  published: boolean;
  operation: ImportOperation;
  catalogHasMore?: boolean;
  priceHasMore?: boolean;
};

export type { ImportOperation } from "./contracts";

type SimConfig = { catalogSize?: number; priceLevel?: number; volatilityPct?: number };

type IncomingItem = HarvestedItem;

async function log(runId: string, level: "INFO" | "WARN" | "ERROR", message: string, context?: unknown) {
  await db.syncLog.create({
    data: {
      runId,
      level,
      message,
      context: context ? JSON.stringify(context) : null,
    },
  });
}

function roundPrice(p: number): number {
  if (p >= 1000) return Math.round(p / 5) * 5;
  if (p >= 200) return Math.round(p / 2) * 2;
  return Math.max(1, Math.round(p));
}

function safeJsonArray(raw: string): string[] {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map((x) => String(x)) : [];
  } catch {
    return [];
  }
}

function jitter(rng: () => number, last: number, volPct: number): number {
  const drift = (rng() * 2 - 1) * volPct;
  const bounded = Math.min(Math.max(drift, -8), 8);
  return roundPrice(last * (1 + bounded / 100));
}

// deterministic RNG per run
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function latestPricesByListing(listingIds: string[]): Promise<Map<string, { price: number; inStock: boolean }>> {
  if (!listingIds.length) return new Map();
  const records = await db.$queryRaw<Array<{ listingId: string; price: number; inStock: boolean }>>(Prisma.sql`
    SELECT DISTINCT ON ("listingId") "listingId", "price", "inStock"
    FROM "PriceRecord"
    WHERE "listingId" IN (${Prisma.join(listingIds)})
    ORDER BY "listingId", "recordedAt" DESC
  `);
  const map = new Map<string, { price: number; inStock: boolean }>();
  for (const r of records) {
    if (!map.has(r.listingId)) map.set(r.listingId, { price: r.price, inStock: r.inStock });
  }
  return map;
}

type SyncListing = {
  id: string;
  matchKey: string;
  shopProductName: string | null;
  url: string | null;
  inStock: boolean;
  productId: string;
  product: { id: string; slug: string; name: string; unit: string; imageUrl?: string | null; brand?: string | null };
  sources: Array<{ url: string; kind: string; locatorType: string | null; itemLocator: string | null; fieldMap: string | null; isPrimary: boolean }>;
};

const syncListingSelect = {
  id: true,
  matchKey: true,
  shopProductName: true,
  url: true,
  inStock: true,
  productId: true,
  product: { select: { id: true, slug: true, name: true, unit: true, imageUrl: true, brand: true } },
  sources: {
    where: { status: "ACTIVE" },
    select: { url: true, kind: true, locatorType: true, itemLocator: true, fieldMap: true, isPrimary: true },
    orderBy: [{ isPrimary: "desc" }, { lastSeenAt: "desc" }],
  },
} satisfies Prisma.ListingSelect;

async function buildSimulationItems(shopId: string, listings: SyncListing[], cfg: SimConfig): Promise<IncomingItem[]> {
  const rng = mulberry32(Date.now() % 2147483647);
  const shop = await db.shop.findUniqueOrThrow({ where: { id: shopId }, include: { country: true } });

  if (listings.length > 0) {
    // price refresh of the existing catalog
    const latest = await latestPricesByListing(listings.map((l) => l.id));
    const items: IncomingItem[] = [];
    for (const l of listings) {
      const last = latest.get(l.id);
      if (!last) continue;
      const price = jitter(rng, last.price, cfg.volatilityPct ?? 2);
      const inStock = last.inStock ? rng() > 0.02 : rng() < 0.25;
      items.push({
        matchKey: l.matchKey,
        shopProductName: l.product.name,
        url: l.url ?? shop.website,
        price,
        inStock,
        // simulation re-uses the known canonical image URL as the shop-side
        // source; live adapters parse it off the provider page instead
        imageUrl: l.product.imageUrl ?? undefined,
        unit: l.product.unit || undefined,
        brand: l.product.brand ?? undefined,
      });
    }
    return items;
  }

  // A simulation may exercise existing mappings, but it must never create a
  // customer-visible catalog or infer a new provider catalog from other shops.
  return [];
}

async function liveFetch(
  shop: { id: string; key: string; website: string; adapterKey: string; adapterConfig: string | null; scheduleMaxItems: number; catalogCursor: string | null; harvestDefinition: { key: string; adapterKey: string; version: string; strategy: string; enabled: boolean; config: string } | null },
  runId: string,
  targets: KnownListingTarget[],
  timeoutMs: number,
  lease?: ImportLease,
): Promise<{ ok: boolean; reason?: string; items?: IncomingItem[]; attemptId: string; nextCursor?: string | null; catalogComplete?: boolean; errorsCount?: number }> {
  const startedAt = new Date();
  const attempt = await withImportLease(lease, (tx) => tx.harvestAttempt.create({
    data: {
      shopId: shop.id,
      syncRunId: runId,
      strategy: "HTTP",
      requestedUrl: shop.website,
      startedAt,
    },
  }));
  try {
    const result = await harvestProvider({ ...shop, targets, timeoutMs, maxItems: Math.max(1, shop.scheduleMaxItems), cursor: targets.length ? null : shop.catalogCursor, definition: shop.harvestDefinition ?? undefined });
    const finishedAt = new Date();
    const catalogPage = result.catalogComplete !== undefined;
    const status = result.failures?.length ? "PARTIAL" : result.items.length ? "SUCCESS" : catalogPage ? "EMPTY_PAGE" : "EMPTY";
    await withImportLease(lease, (tx) => tx.harvestAttempt.update({
      where: { id: attempt.id },
      data: {
        strategy: result.strategy,
        status,
        finalUrl: result.finalUrl,
        itemsFound: result.items.length,
        responseHash: result.responseHash,
        adapterVersion: result.adapterVersion,
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        metadata: JSON.stringify(result.metadata),
        finishedAt,
      },
    }));
    return {
      ok: result.items.length > 0 || catalogPage,
      items: result.items,
      attemptId: attempt.id,
      reason: result.items.length || catalogPage ? undefined : `No mapped priced items found for adapter "${shop.adapterKey}"`,
      nextCursor: result.nextCursor,
      catalogComplete: result.catalogComplete,
      errorsCount: result.failures?.length ?? 0,
    };
  } catch (e) {
    const failure = classifyHarvestFailure(e);
    const finishedAt = new Date();
    await withImportLease(lease, (tx) => tx.harvestAttempt.update({
      where: { id: attempt.id },
      data: {
        status: failure.challengeType ? "CHALLENGED" : "FAILED",
        challengeType: failure.challengeType,
        error: failure.message.slice(0, 2_000),
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        finishedAt,
      },
    }));
    return { ok: false, reason: `fetch failed: ${failure.message}`, attemptId: attempt.id };
  }
}

export async function runShopSyncLocal(shopId: string, trigger: "MANUAL" | "SCHEDULED" = "MANUAL", operation: ImportOperation = "PRICE_REFRESH", lease?: ImportLease): Promise<SyncOutcome> {
  if (process.env.IMPORT_WORKER_CHILD !== "1") throw new Error("Provider imports may run only inside the dedicated import worker");
  const shop = await db.shop.findUnique({ where: { id: shopId }, include: { country: true, harvestDefinition: true } });
  if (!shop) throw new Error("Shop not found");

  const config = await getSiteConfig();
  const globalMode = config["sync.adapterMode"] === "simulation" ? "simulation" : "live";
  const mode: "live" | "simulation" = shop.adapterMode === "simulation"
    ? "simulation"
    : shop.adapterMode === "live"
      ? "live"
      : globalMode;
  if (mode === "simulation" && process.env.PRICE_LENS_REAL_DATA_ONLY?.toLowerCase() !== "false") {
    throw new Error("Simulation syncs are disabled in real-data mode; use a reviewed real importer target");
  }
  if (mode === "live" && shop.status !== "ACTIVE") {
    throw new Error(`Shop is ${shop.status.toLowerCase()} and cannot publish a live sync`);
  }
  const snapshotSource = mode === "simulation" ? "SIMULATION" : "SYNC";
  const tolerance = Number(config["sync.priceTolerancePct"] ?? 25);

  const startedAt = new Date();
  const run = await withImportLease(lease, async (tx) => {
    const created = await tx.syncRun.create({
      data: {
        shopId,
        trigger,
        operation,
        status: "RUNNING",
        adapter: shop.adapterKey,
        mode,
        startedAt,
        message: "Run started",
      },
    });
    if (lease) {
      const linked = await tx.importJob.updateMany({
        where: { id: lease.jobId, status: "RUNNING", lockedBy: lease.workerId, leaseToken: lease.leaseToken },
        data: { syncRunId: created.id },
      });
      if (linked.count !== 1) throw new Error("Import job lease was lost before its sync run could be linked");
    }
    return created;
  });
  if (operation === "PRICE_REFRESH") {
    await withImportLease(lease, (tx) => tx.shop.update({ where: { id: shopId }, data: { lastSyncAt: startedAt, lastSyncStatus: "RUNNING" } }));
  }
  await log(run.id, "INFO", `Run started — shop "${shop.name}" (${shop.country.flag} ${shop.country.slug}), trigger=${trigger}, operation=${operation}, adapter=${shop.adapterKey}, mode=${mode}`);

  const batchSize = Math.max(1, shop.scheduleMaxItems);
  const batchStart = operation === "PRICE_REFRESH" ? Math.max(0, shop.priceCursor) : 0;
  // Keep the persisted numeric cursor contract while making database work
  // proportional to the configured batch. The extra row establishes whether
  // a continuation is required without a whole-catalog count or materialize.
  let existingListings: SyncListing[] = operation === "PRICE_REFRESH"
    ? await db.listing.findMany({
        where: { shopId, status: "ACTIVE" },
        orderBy: { id: "asc" },
        skip: batchStart,
        take: batchSize + 1,
        select: syncListingSelect,
      })
    : [];
  const priceHasMoreFromQuery = existingListings.length > batchSize;
  if (priceHasMoreFromQuery) existingListings = existingListings.slice(0, batchSize);
  const batchEnd = batchStart + existingListings.length;
  const targets: KnownListingTarget[] = existingListings.map((listing) => ({
    matchKey: listing.matchKey,
    name: listing.shopProductName || listing.product.name,
    slug: listing.product.slug,
    unit: listing.product.unit,
    url: listing.url,
    sources: listing.sources,
  }));
  const metaMap = mode === "live" ? await loadMetaMap(shop.countryId) : [];

  let items: IncomingItem[] = [];
  let harvestAttemptId: string | null = null;
  let status = "SUCCESS";
  let message = "OK";
  let errors = 0;
  let catalogHasMore = false;
  let catalogNextCursor: string | null = shop.catalogCursor;
  let catalogComplete = shop.catalogComplete;
  let priceHasMore = operation === "PRICE_REFRESH" && priceHasMoreFromQuery;

  if (operation === "PRICE_REFRESH" && !targets.length) {
    if (shop.priceCursor > 0) {
      await withImportLease(lease, (tx) => tx.shop.update({ where: { id: shopId }, data: { priceCursor: 0 } }));
      message = "Approved listing set changed during refresh; cursor reset for the next complete cycle";
    }
    message = "No approved listings to refresh; run catalog discovery and approve products first";
    await log(run.id, "INFO", message);
    await finishRun(run.id, shopId, startedAt, { status, message, errors }, true, lease);
    return { ...buildOutcome(run.id, shop, mode, operation, { status, message, errors, items: 0, matched: 0, updated: 0, newL: 0, newP: 0, persisted: 0 }, startedAt), priceHasMore: false };
  }

  try {
    if (mode === "live") {
      const fetchTargets = operation === "CATALOG_DISCOVERY" ? [] : targets;
      const fetched = await liveFetch(shop, run.id, fetchTargets, Number(config["sync.liveFetchTimeoutMs"] ?? 8000), lease);
      harvestAttemptId = fetched.attemptId;
      if (!fetched.ok || !fetched.items) {
        await log(run.id, "ERROR", `Live fetch did not produce items: ${fetched.reason}`);
        errors += 1;
        status = "FAILED";
        message = `Live fetch failed — ${fetched.reason}`;
        await finishRun(run.id, shopId, startedAt, { status, message, errors }, true, lease);
        return buildOutcome(run.id, shop, mode, operation, { status, message, errors, items: [], matched: 0, updated: 0, newL: 0, newP: 0, persisted: 0 }, startedAt);
      }
      if (operation === "CATALOG_DISCOVERY") {
        catalogHasMore = fetched.catalogComplete === false;
        catalogNextCursor = fetched.nextCursor ?? null;
        catalogComplete = fetched.catalogComplete ?? true;
      }
      if (fetched.errorsCount) {
        errors += fetched.errorsCount;
        status = "PARTIAL";
        await log(run.id, "WARN", `${fetched.errorsCount} provider item${fetched.errorsCount === 1 ? "" : "s"} could not be harvested; the completed items were preserved`);
      }
      items = operation === "PRICE_REFRESH"
        ? fetched.items.filter((item) => targets.some((target) => target.matchKey === item.matchKey))
        : fetched.items;
      if (operation === "CATALOG_DISCOVERY" && !items.length) {
        // A zero-product response is never a successful inventory scan. A
        // non-terminal empty batch may still advance past stale URLs, so keep
        // the cursor/continuation but mark the run partial; a terminal empty
        // catalog is a hard failure and must be retried/investigated.
        errors += 1;
        status = fetched.catalogComplete === true ? "FAILED" : "PARTIAL";
        message = fetched.catalogComplete === true
          ? "Catalog returned no valid products; completion was not accepted"
          : "Catalog batch returned no valid products; cursor continuation retained for the next batch";
        await log(run.id, status === "FAILED" ? "ERROR" : "WARN", message);
      }
    } else {
      const cfg: SimConfig = {};
      try {
        Object.assign(cfg, shop.adapterConfig ? JSON.parse(shop.adapterConfig) : {});
      } catch { /* bad JSON — defaults */ }
      items = await buildSimulationItems(shopId, existingListings, cfg);
      await log(run.id, "INFO", `Simulation adapter produced ${items.length} items (volatility ${cfg.volatilityPct ?? 2}%, priceLevel ${cfg.priceLevel ?? 1})`);
    }
  } catch (e) {
    await log(run.id, "ERROR", `Adapter crashed: ${(e as Error).message}`);
    errors += 1;
    status = "FAILED";
    message = (e as Error).message;
    await finishRun(run.id, shopId, startedAt, { status, message, errors }, true, lease);
    return buildOutcome(run.id, shop, mode, operation, { status, message, errors, items: [], matched: 0, updated: 0, newL: 0, newP: 0, persisted: 0 }, startedAt);
  }

  if (!items.length && operation !== "CATALOG_DISCOVERY") {
    status = "PARTIAL";
    message = "No items produced — check adapter config";
    await log(run.id, "WARN", message);
    await finishRun(run.id, shopId, startedAt, { status, message, errors }, true, lease);
    return buildOutcome(run.id, shop, mode, operation, { status, message, errors, items: [], matched: 0, updated: 0, newL: 0, newP: 0, persisted: 0 }, startedAt);
  }

  if (operation === "CATALOG_DISCOVERY") {
    // Discovery needs existing rows only for the harvested keys in this page.
    // Loading them after harvest avoids retaining the shop's full catalog.
    const matchKeys = [...new Set(items.map((item) => item.matchKey))];
    existingListings = matchKeys.length
      ? await db.listing.findMany({
          where: { shopId, status: "ACTIVE", matchKey: { in: matchKeys } },
          select: syncListingSelect,
        })
      : [];
    const listingByMatchKey = new Map(existingListings.map((listing) => [listing.matchKey, listing]));
    let matched = 0;
    let staged = 0;
    for (const item of items) {
      const listing = listingByMatchKey.get(item.matchKey);
      const classification = classifyIncoming(item.shopProductName, metaMap);
      await persistListingSource({
        shopId,
        listingId: listing?.id,
        productId: listing?.productId,
        item,
        status: listing ? "ACTIVE" : "PENDING",
        origin: "DISCOVERED",
        kind: item.sourceKind,
        locatorType: item.locatorType,
        itemLocator: item.itemLocator,
        isPrimary: Boolean(listing && (!item.sourceKind || item.sourceKind === "DETAIL_PAGE")),
        harvestAttemptId,
        classification: {
          categoryId: classification?.categoryId ?? null,
          score: classification?.score ?? null,
          method: classification && classification.score >= 5 ? "META_HEURISTIC" : "AMBIGUOUS_REVIEW",
          llmSuggestion: null,
        },
        lease,
      });
      if (listing) matched += 1;
      else staged += 1;
    }
    const inventoryCount = await db.listingSource.count({ where: { shopId } });
    await withImportLease(lease, (tx) => tx.shop.update({
      where: { id: shopId },
      data: { catalogCursor: catalogNextCursor, catalogComplete, catalogItemsSeen: inventoryCount, lastCatalogAt: new Date() },
    }));
    message = `${items.length} catalog items scanned; ${staged} held for admin approval, ${matched} already approved; no prices published`;
    await log(run.id, "INFO", message);
    await finishRun(run.id, shopId, startedAt, { status, message, errors, items: items.length, matched, updated: 0, newL: staged, newP: 0 }, true, lease);
    return { ...buildOutcome(run.id, shop, mode, operation, { status, message, errors, items: items.length, matched, updated: 0, newL: staged, newP: 0, persisted: 0 }, startedAt), catalogHasMore };
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const todayK = dayKey(today);

  // deterministic matching pass
  const listingByMatchKey = new Map(existingListings.map((l) => [l.matchKey, l]));

  let matched = 0;
  let updated = 0;
  let newListingCount = 0;
  let newProductCount = 0;
  let persisted = 0;
  const warnPrices: string[] = [];
  const priceAlerts: { productId: string; productSlug: string; productName: string; from: number; to: number; fromInStock: boolean; inStock: boolean }[] = [];

  // image URL validation budget for this run (load-checks are network calls —
  // capped per run so syncs stay fast; results cached 24h per URL)
  const imageValidationEnabled = config["sync.imageValidationEnabled"] !== false;
  let imageChecksLeft = Number(config["sync.imageCheckPerRun"] ?? 8);
  let imagesOk = 0;
  let imagesBroken = 0;

  const validateAndAttachImage = async (
    item: IncomingItem,
    targets: { listingId: string; productId: string }
  ) => {
    if (!item.imageUrl || !imageValidationEnabled) return;
    if (imageChecksLeft <= 0) return;
    imageChecksLeft -= 1;
    const check = await checkImageSrc(item.imageUrl);
    if (!check.ok) {
      imagesBroken += 1;
      await log(run.id, "WARN", `Provider image rejected — ${describeCheck(item.imageUrl, check)}`);
      return;
    }
    imagesOk += 1;
    // keep every source URL seen (future expansion), promote as the active one
    await withImportLease(lease, async (tx) => {
      const listingRow = await tx.listing.findUnique({ where: { id: targets.listingId }, select: { imageUrls: true } });
      const candidates: string[] = listingRow?.imageUrls ? safeJsonArray(listingRow.imageUrls) : [];
      if (!candidates.includes(item.imageUrl!)) candidates.push(item.imageUrl!);
      await tx.listing.update({
        where: { id: targets.listingId },
        data: { imageUrl: item.imageUrl, imageUrls: JSON.stringify(candidates.slice(-6)) },
      });
      // Promote a validated source URL only when the canonical image is absent or known broken.
      const productRow = await tx.product.findUnique({ where: { id: targets.productId }, select: { imageUrl: true, imageStatus: true } });
      if (productRow && (!productRow.imageUrl || productRow.imageStatus === "BROKEN")) {
        await tx.product.update({
          where: { id: targets.productId },
          data: { imageUrl: item.imageUrl, imageStatus: "OK", imageCheckedAt: new Date(), imageSource: shop.key },
        });
      }
    });
  };

  for (const item of items) {
    const existing = listingByMatchKey.get(item.matchKey);
    if (existing) {
      matched += 1;
      const prev = await db.priceRecord.findFirst({
        where: {
          listingId: existing.id,
          // A provider item that is out of stock has no publishable price for
          // today. Compare against the last in-stock snapshot before today so
          // an unavailable/placeholder amount can never replace that price.
          recordedAt: { lt: today },
          ...(mode === "live" ? { source: { in: [...PUBLISHED_PRICE_SOURCES] } } : {}),
        },
        orderBy: { recordedAt: "desc" },
      });

      const todayRecord = await db.priceRecord.findUnique({
        where: { listingId_recordedAt: { listingId: existing.id, recordedAt: today } },
        select: { source: true },
      });
      if (mode === "simulation" && todayRecord && isPublishedPriceSource(todayRecord.source)) {
        await log(run.id, "WARN", `Simulation skipped ${item.shopProductName} — today's published snapshot is preserved`);
        continue;
      }
      if (mode === "live" && todayRecord && todayRecord.source !== "SYNC" && isPublishedPriceSource(todayRecord.source)) {
        await log(run.id, "WARN", `Live sync preserved today's ${todayRecord.source} snapshot for ${item.shopProductName}`);
        continue;
      }
      const priceChanged = !prev || prev.price !== item.price;
      const availabilityChanged = existing.inStock !== item.inStock;
      // Keep unavailable observations, but do not turn their often-placeholder
      // amounts into a price-change claim or trigger proof capture.
      const changeData = prev && priceChanged && prev.inStock && item.inStock && mode === "live" ? {
        shopId,
        listingId: existing.id,
        oldPrice: prev.price,
        newPrice: item.price,
        oldInStock: prev.inStock,
        newInStock: item.inStock,
        productUrl: item.url ?? shop.website,
        sourceKind: item.sourceKind ?? "DETAIL_PAGE",
        locatorType: item.locatorType,
        itemLocator: item.itemLocator,
        evidenceExcerpt: JSON.stringify({ name: item.shopProductName, price: item.price, inStock: item.inStock, unit: item.unit ?? existing.product.unit ?? "", url: item.url ?? shop.website, observedAt: new Date().toISOString() }),
      } : null;
      // PriceRecord is a sellable-price history, not an availability ledger.
      // Keep the last in-stock record when the provider says OUT OF STOCK;
      // append-only ListingSourceObservation still captures that raw fact.
      let record: { id: string; price: number; inStock: boolean } | null = null;
      if (item.inStock) {
        record = await db.$transaction(async (tx) => {
          await assertImportLease(tx, lease);
          const current = await tx.priceRecord.upsert({
            where: { listingId_recordedAt: { listingId: existing.id, recordedAt: today } },
            update: { price: item.price, inStock: true, source: snapshotSource, syncRunId: run.id, harvestAttemptId },
            create: { listingId: existing.id, price: item.price, inStock: true, recordedAt: today, source: snapshotSource, syncRunId: run.id, harvestAttemptId },
          });
          if (changeData) {
            const priceChange = await tx.priceChangeLog.create({ data: { ...changeData, priceRecordId: current.id, previousPriceRecordId: prev?.id ?? null, harvestAttemptId, evidenceSha256: createHash("sha256").update(changeData.evidenceExcerpt).digest("hex") } });
            await tx.importJob.create({
              data: {
                shopId,
                priceChangeLogId: priceChange.id,
                trigger: "SCHEDULED",
                operation: "PRICE_PROOF",
                priority: Math.max(1, shop.schedulePriority - 10),
                maxAttempts: 6,
                payload: JSON.stringify({ priceChangeLogId: priceChange.id }),
              },
            });
          }
          return current;
        });
        persisted += 1;
      } else {
        // Remove only a same-day sync/simulation snapshot that may have been
        // written by an earlier attempt; manual/API evidence is preserved.
        await db.$transaction(async (tx) => {
          await assertImportLease(tx, lease);
          await tx.priceRecord.deleteMany({ where: { listingId: existing.id, recordedAt: today, source: snapshotSource } });
        });
      }
      if (priceChanged || availabilityChanged) updated += 1;
      if (prev) {
        // External/local proof is intentionally conditional on an actual price
        // change. Availability-only transitions remain in the normal sync log.
        const pct = prev.price ? ((item.price - prev.price) / prev.price) * 100 : 0;
        if (Math.abs(pct) > tolerance && prev.inStock && item.inStock) {
          warnPrices.push(`${item.shopProductName}: ${prev.price} → ${item.price} (${pct.toFixed(1)}%)`);
        }
        // Out-of-stock amounts are retained as provenance, but must never
        // trigger price alerts: they are commonly stale or placeholder values.
        if (prev.price !== item.price && prev.inStock && item.inStock) {
          const listingRow = existingListings.find((l) => l.id === existing.id);
          if (listingRow) {
            priceAlerts.push({
              productId: listingRow.productId,
              productSlug: listingRow.product.slug,
              productName: item.shopProductName,
              from: prev.price,
              to: item.price,
              fromInStock: prev.inStock,
              inStock: item.inStock,
            });
          }
        }
        if (availabilityChanged) {
          await log(run.id, "INFO", `Stock change — ${item.shopProductName}: ${prev.inStock ? "in stock → OUT OF STOCK" : "out of stock → back in stock"}`);
        }
      } else if (availabilityChanged) {
        await log(run.id, "INFO", `Stock change — ${item.shopProductName}: ${existing.inStock ? "in stock → OUT OF STOCK" : "out of stock → back in stock"}`);
      }
      if (mode === "live") {
        await withImportLease(lease, (tx) => tx.listing.update({
          where: { id: existing.id },
          data: { inStock: item.inStock, lastSeenAt: new Date(), url: item.sourceKind === "LIST_PAGE" || item.sourceKind === "CATEGORY_PAGE" || item.sourceKind === "API_ENDPOINT" ? undefined : item.url ?? undefined },
        }));
        await persistListingSource({
          shopId,
          listingId: existing.id,
          productId: existing.productId,
          item,
          status: "ACTIVE",
          origin: "DISCOVERED",
          kind: item.sourceKind,
          locatorType: item.locatorType,
          itemLocator: item.itemLocator,
          harvestAttemptId,
          isPrimary: !item.sourceKind || item.sourceKind === "DETAIL_PAGE",
          lease,
        });
        await validateAndAttachImage(item, { listingId: existing.id, productId: existing.productId });
      }
    } else {
      if (mode === "simulation") {
        await log(run.id, "WARN", `Simulation skipped unknown listing "${item.shopProductName}" — simulations cannot publish catalog rows`);
        continue;
      }
      // Discovery is inventory, not publication. Even a strong deterministic
      // match must be reviewed before it can create/merge a shop listing.
      const product = await db.product.findFirst({
        where: { countryId: shop.countryId, matchKey: item.matchKey },
      });
      const classification = classifyIncoming(item.shopProductName, metaMap);
      const classificationScore = classification?.score ?? null;
      await persistListingSource({
        shopId,
        productId: product?.id,
        item,
        status: "PENDING",
        origin: "DISCOVERED",
        kind: item.sourceKind,
        locatorType: item.locatorType,
        itemLocator: item.itemLocator,
        harvestAttemptId,
        classification: {
          categoryId: classification?.categoryId ?? null,
          score: classificationScore,
          method: classificationScore != null && classificationScore >= 5 ? "META_HEURISTIC" : "AMBIGUOUS_REVIEW",
          // An external LLM is intentionally opt-in. Ambiguous rows remain
          // visible for approval rather than being silently auto-created.
          llmSuggestion: null,
        },
        lease,
      });
      await log(run.id, "INFO", product
        ? `New shop link discovered for "${product.name}" — queued for listing merge approval`
        : `New product discovered — "${item.shopProductName}" — queued for product approval${classificationScore != null && classificationScore < 5 ? " (ambiguous category; AI/manual review required)" : ""}`);
    }
  }

  // price records for brand-new listings (created above) are written here
  {
    const newListings = await db.listing.findMany({
      where: {
        shopId,
        status: "ACTIVE",
        inStock: true,
        matchKey: { in: [...new Set(items.map((item) => item.matchKey))] },
        priceRecords: { none: { recordedAt: today } },
      },
      select: { id: true, matchKey: true },
    });
    const itemByMatchKey = new Map(items.map((i) => [i.matchKey, i]));
    for (const l of newListings) {
      const item = itemByMatchKey.get(l.matchKey);
      if (!item || !item.inStock) continue;
      await withImportLease(lease, (tx) => tx.priceRecord.create({
        data: { listingId: l.id, price: item.price, inStock: true, recordedAt: today, source: snapshotSource, syncRunId: run.id, harvestAttemptId },
      }));
      persisted += 1;
      updated += 1;
    }
  }

  if (warnPrices.length) {
    for (const w of warnPrices.slice(0, 8)) {
      await log(run.id, "WARN", `Price jump beyond ${tolerance}% tolerance — ${w}`);
    }
    if (warnPrices.length > 8) await log(run.id, "WARN", `...and ${warnPrices.length - 8} more tolerance warnings`);
  }

  // image URL pipeline summary (checks are capped per run; cached 24h per URL)
  if (imageValidationEnabled && (imagesOk > 0 || imagesBroken > 0)) {
    await log(
      run.id,
      imagesBroken ? "WARN" : "INFO",
      `Images — ${imagesOk} URL${imagesOk === 1 ? "" : "s"} passed the load-check and were attached, ${imagesBroken} rejected (URLs only; originals are never copied)`
    );
  }

  await log(run.id, "INFO", `Summary — found ${items.length}, matched ${matched}, listings updated ${updated}, new listings ${newListingCount}, new products ${newProductCount}, warnings ${warnPrices.length}`);

  // price alerts for watchers (favorites) on this shop's changed listings
  if (mode === "live" && priceAlerts.length) {
    let notified = 0;
    for (const a of priceAlerts.slice(0, 40)) {
      notified += await notifyPriceChange({
        productId: a.productId,
        productSlug: a.productSlug,
        productName: a.productName,
        shopName: shop.name,
        from: a.from,
        to: a.to,
        fromInStock: a.fromInStock,
        inStock: a.inStock,
        countrySlug: shop.country.slug,
        currencySymbol: shop.country.currencySymbol,
      }).catch(() => 0);
      // target-price alerts (watchers who set a number)
      await notifyTargetHit({
        productId: a.productId,
        productSlug: a.productSlug,
        productName: a.productName,
        shopName: shop.name,
        price: a.to,
        inStock: a.inStock,
        countrySlug: shop.country.slug,
        currencySymbol: shop.country.currencySymbol,
      }).catch(() => 0);
    }
    if (notified > 0) {
      await log(run.id, "INFO", `Notifications — price alerts sent to ${notified} watchers`);
    }
  }

  // weekly watchlist digest — at most once per 6 days per country
  if (mode === "live" && (status === "SUCCESS" || status === "PARTIAL")) {
    const digestUsers = await notifyWeeklyDigest({
      countryId: shop.countryId,
      countrySlug: shop.country.slug,
      currencySymbol: shop.country.currencySymbol,
    }).catch(() => 0);
    if (digestUsers > 0) {
      await log(run.id, "INFO", `Weekly digest — watchlist summaries sent to ${digestUsers} users (bell + email)`);
    }
  }

  if (status === "SUCCESS" && warnPrices.length) status = "SUCCESS";
  message = mode === "simulation"
    ? `Simulation only — ${items.length} items, ${updated} test updates; not published and no alerts sent`
    : `${items.length} items → ${updated} published price updates${newListingCount ? `, ${newListingCount} new listings` : ""}${newProductCount ? `, ${newProductCount} new products` : ""}`;

  if (operation === "PRICE_REFRESH") {
    await withImportLease(lease, (tx) => tx.shop.update({ where: { id: shopId }, data: { priceCursor: priceHasMore ? batchEnd : 0 } }));
  }
  await finishRun(run.id, shopId, startedAt, { status, message, errors, items: items.length, matched, updated, newL: newListingCount, newP: newProductCount }, !priceHasMore, lease);
  return { ...buildOutcome(run.id, shop, mode, operation, { status, message, errors, items: items.length, matched, updated, newL: newListingCount, newP: newProductCount, persisted }, startedAt), priceHasMore };
}

async function finishRun(
  runId: string,
  shopId: string,
  startedAt: Date,
  data: { status: string; message: string; errors: number; items?: number; matched?: number; updated?: number; newL?: number; newP?: number },
  advanceSchedule = true,
  lease?: ImportLease,
) {
  const finishedAt = new Date();
  const durationMs = finishedAt.getTime() - startedAt.getTime();
  const schedule = await db.shop.findUniqueOrThrow({
    where: { id: shopId },
    select: {
      syncIntervalHours: true,
      scheduleTimezone: true,
      scheduleWindowStart: true,
      scheduleWindowEnd: true,
      scheduleJitterMinutes: true,
      scheduleMaxRetries: true,
      scheduleRetryCount: true,
      scheduleBackoffMinutes: true,
    },
  });
  const runState = await db.syncRun.findUniqueOrThrow({ where: { id: runId }, select: { operation: true } });
  const next = runState.operation === "PRICE_REFRESH" && advanceSchedule ? nextScheduledRun(shopId, finishedAt, data.status, schedule) : null;
  await withImportLease(lease, async (tx) => {
  await tx.syncRun.update({
    where: { id: runId },
    data: {
      status: data.status,
      finishedAt,
      durationMs,
      message: data.message,
      errorsCount: data.errors,
      itemsFound: data.items ?? 0,
      itemsMatched: data.matched ?? 0,
      itemsUpdated: data.updated ?? 0,
      itemsNew: data.newL ?? 0,
      newProducts: data.newP ?? 0,
    },
  });
  if (next) {
    await tx.shop.update({
      where: { id: shopId },
      data: {
        lastSyncAt: finishedAt,
        lastSyncStatus: data.status,
        lastSyncMessage: data.message,
        nextSyncAt: next.nextSyncAt,
        scheduleRetryCount: next.scheduleRetryCount,
      },
    });
  }
  });
  await log(runId, "INFO", `Run finished in ${durationMs}ms — ${data.status}`);
}

function buildOutcome(
  runId: string,
  shop: { id: string; name: string },
  mode: "live" | "simulation",
  operation: ImportOperation,
  x: { status: string; message: string; errors: number; items: number[] | number; matched: number; updated: number; newL: number; newP: number; persisted: number },
  startedAt: Date,
): SyncOutcome {
  const items = Array.isArray(x.items) ? x.items.length : x.items;
  return {
    runId,
    shopId: shop.id,
    shopName: shop.name,
    status: x.status,
    itemsFound: items,
    itemsMatched: x.matched,
    itemsUpdated: x.updated,
    itemsNew: x.newL,
    newProducts: x.newP,
    errorsCount: x.errors,
    durationMs: Math.max(0, Date.now() - startedAt.getTime()),
    message: x.message,
    mode,
    published: mode === "live" && x.persisted > 0,
    operation,
  };
}
