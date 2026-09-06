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
import { invalidateMarketCache } from "./market";
import { notifyPriceChange, notifyTargetHit, notifyWeeklyDigest } from "./notify";
import { checkImageSrc, describeCheck } from "./images";
import { createHash } from "node:crypto";
import { processPendingPriceProofs } from "./price-proof";
import { persistListingSource } from "./harvest/core/inventory";
import { nextScheduledRun } from "./harvest/core/schedule";
import {
  classifyHarvestFailure,
  harvestProvider,
  type HarvestedItem,
  type KnownListingTarget,
} from "./harvest";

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
};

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
  const records = await db.priceRecord.findMany({
    where: { listingId: { in: listingIds } },
    orderBy: { recordedAt: "desc" },
  });
  const map = new Map<string, { price: number; inStock: boolean }>();
  for (const r of records) {
    if (!map.has(r.listingId)) map.set(r.listingId, { price: r.price, inStock: r.inStock });
  }
  return map;
}

async function buildSimulationItems(shopId: string, cfg: SimConfig): Promise<IncomingItem[]> {
  const rng = mulberry32(Date.now() % 2147483647);
  const shop = await db.shop.findUniqueOrThrow({ where: { id: shopId }, include: { country: true } });

  const listings = await db.listing.findMany({
    where: { shopId, status: "ACTIVE" },
    include: { product: { select: { id: true, name: true, slug: true, matchKey: true, imageUrl: true, unit: true, brand: true } } },
  });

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
  shop: { id: string; key: string; website: string; adapterKey: string; adapterConfig: string | null; scheduleMaxItems: number },
  runId: string,
  targets: KnownListingTarget[],
  timeoutMs: number,
): Promise<{ ok: boolean; reason?: string; items?: IncomingItem[]; attemptId: string }> {
  const startedAt = new Date();
  const attempt = await db.harvestAttempt.create({
    data: {
      shopId: shop.id,
      syncRunId: runId,
      strategy: "HTTP",
      requestedUrl: shop.website,
      startedAt,
    },
  });
  try {
    const result = await harvestProvider({ ...shop, targets, timeoutMs, maxItems: Math.max(1, shop.scheduleMaxItems) });
    const finishedAt = new Date();
    const status = result.items.length ? "SUCCESS" : "EMPTY";
    await db.harvestAttempt.update({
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
    });
    return {
      ok: result.items.length > 0,
      items: result.items,
      attemptId: attempt.id,
      reason: result.items.length ? undefined : `No mapped priced items found for adapter "${shop.adapterKey}"`,
    };
  } catch (e) {
    const failure = classifyHarvestFailure(e);
    const finishedAt = new Date();
    await db.harvestAttempt.update({
      where: { id: attempt.id },
      data: {
        status: failure.challengeType ? "CHALLENGED" : "FAILED",
        challengeType: failure.challengeType,
        error: failure.message.slice(0, 2_000),
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        finishedAt,
      },
    });
    return { ok: false, reason: `fetch failed: ${failure.message}`, attemptId: attempt.id };
  }
}

export async function runShopSync(shopId: string, trigger: "MANUAL" | "SCHEDULED" = "MANUAL"): Promise<SyncOutcome> {
  const shop = await db.shop.findUnique({ where: { id: shopId }, include: { country: true } });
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
  const run = await db.syncRun.create({
    data: {
      shopId,
      trigger,
      status: "RUNNING",
      adapter: shop.adapterKey,
      mode,
      startedAt,
      message: "Run started",
    },
  });
  await db.shop.update({ where: { id: shopId }, data: { lastSyncAt: startedAt, lastSyncStatus: "RUNNING" } });
  await log(run.id, "INFO", `Run started — shop "${shop.name}" (${shop.country.flag} ${shop.country.slug}), trigger=${trigger}, adapter=${shop.adapterKey}, mode=${mode}`);

  const existingListings = await db.listing.findMany({
    where: { shopId },
    select: {
      id: true,
      matchKey: true,
      shopProductName: true,
      url: true,
      productId: true,
      product: { select: { id: true, slug: true, name: true, unit: true } },
      sources: {
        where: { status: "ACTIVE" },
        select: { url: true, kind: true, locatorType: true, itemLocator: true, fieldMap: true, isPrimary: true },
        orderBy: [{ isPrimary: "desc" }, { lastSeenAt: "desc" }],
      },
    },
  });
  const targets: KnownListingTarget[] = existingListings.slice(0, Math.max(1, shop.scheduleMaxItems)).map((listing) => ({
    matchKey: listing.matchKey,
    name: listing.shopProductName || listing.product.name,
    slug: listing.product.slug,
    unit: listing.product.unit,
    url: listing.url,
    sources: listing.sources,
  }));

  let items: IncomingItem[] = [];
  let harvestAttemptId: string | null = null;
  let status = "SUCCESS";
  let message = "OK";
  let errors = 0;

  try {
    if (mode === "live") {
      const fetched = await liveFetch(shop, run.id, targets, Number(config["sync.liveFetchTimeoutMs"] ?? 8000));
      harvestAttemptId = fetched.attemptId;
      if (!fetched.ok || !fetched.items) {
        await log(run.id, "ERROR", `Live fetch did not produce items: ${fetched.reason}`);
        errors += 1;
        status = "FAILED";
        message = `Live fetch failed — ${fetched.reason}`;
        await finishRun(run.id, shopId, startedAt, { status, message, errors });
        return buildOutcome(run.id, shop, mode, { status, message, errors, items: [], matched: 0, updated: 0, newL: 0, newP: 0, persisted: 0 }, startedAt);
      }
      items = fetched.items;
    } else {
      const cfg: SimConfig = {};
      try {
        Object.assign(cfg, shop.adapterConfig ? JSON.parse(shop.adapterConfig) : {});
      } catch { /* bad JSON — defaults */ }
      items = await buildSimulationItems(shopId, cfg);
      await log(run.id, "INFO", `Simulation adapter produced ${items.length} items (volatility ${cfg.volatilityPct ?? 2}%, priceLevel ${cfg.priceLevel ?? 1})`);
    }
  } catch (e) {
    await log(run.id, "ERROR", `Adapter crashed: ${(e as Error).message}`);
    errors += 1;
    status = "FAILED";
    message = (e as Error).message;
    await finishRun(run.id, shopId, startedAt, { status, message, errors });
    return buildOutcome(run.id, shop, mode, { status, message, errors, items: [], matched: 0, updated: 0, newL: 0, newP: 0, persisted: 0 }, startedAt);
  }

  if (!items.length) {
    status = "PARTIAL";
    message = "No items produced — check adapter config";
    await log(run.id, "WARN", message);
    await finishRun(run.id, shopId, startedAt, { status, message, errors });
    return buildOutcome(run.id, shop, mode, { status, message, errors, items: [], matched: 0, updated: 0, newL: 0, newP: 0, persisted: 0 }, startedAt);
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
  const priceAlerts: { productId: string; productSlug: string; productName: string; from: number; to: number }[] = [];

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
    const listingRow = await db.listing.findUnique({ where: { id: targets.listingId }, select: { imageUrls: true } });
    const candidates: string[] = listingRow?.imageUrls ? safeJsonArray(listingRow.imageUrls) : [];
    if (!candidates.includes(item.imageUrl)) candidates.push(item.imageUrl);
    await db.listing.update({
      where: { id: targets.listingId },
      data: { imageUrl: item.imageUrl, imageUrls: JSON.stringify(candidates.slice(-6)) },
    });
    // promote to canonical product image when missing or broken
    const productRow = await db.product.findUnique({
      where: { id: targets.productId },
      select: { imageUrl: true, imageStatus: true },
    });
    if (productRow && (!productRow.imageUrl || productRow.imageStatus === "BROKEN")) {
      await db.product.update({
        where: { id: targets.productId },
        data: { imageUrl: item.imageUrl, imageStatus: "OK", imageCheckedAt: new Date(), imageSource: shop.key },
      });
    }
  };

  for (const item of items) {
    const existing = listingByMatchKey.get(item.matchKey);
    if (existing) {
      matched += 1;
      const prev = await db.priceRecord.findFirst({
        where: {
          listingId: existing.id,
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
      const record = await db.priceRecord.upsert({
        where: { listingId_recordedAt: { listingId: existing.id, recordedAt: today } },
        update: { price: item.price, inStock: item.inStock, source: snapshotSource, syncRunId: run.id, harvestAttemptId },
        create: { listingId: existing.id, price: item.price, inStock: item.inStock, recordedAt: today, source: snapshotSource, syncRunId: run.id, harvestAttemptId },
      });
      persisted += 1;
      const changed = !prev || prev.price !== record.price || prev.inStock !== record.inStock;
      if (changed) updated += 1;
      if (prev) {
        if (changed && mode === "live") {
          const evidenceExcerpt = JSON.stringify({
            name: item.shopProductName,
            price: item.price,
            inStock: item.inStock,
            unit: item.unit ?? listingByMatchKey.get(item.matchKey)?.product.unit ?? "",
            url: item.url ?? shop.website,
            observedAt: new Date().toISOString(),
          });
          await db.priceChangeLog.create({
            data: {
              shopId,
              listingId: existing.id,
              priceRecordId: record.id,
              previousPriceRecordId: prev.id === record.id ? null : prev.id,
              harvestAttemptId,
              oldPrice: prev.price,
              newPrice: item.price,
              oldInStock: prev.inStock,
              newInStock: item.inStock,
              productUrl: item.url ?? shop.website,
              sourceKind: item.sourceKind ?? "DETAIL_PAGE",
              locatorType: item.locatorType,
              itemLocator: item.itemLocator,
              evidenceExcerpt,
              evidenceSha256: createHash("sha256").update(evidenceExcerpt).digest("hex"),
            },
          });
        }
        const pct = prev.price ? ((item.price - prev.price) / prev.price) * 100 : 0;
        if (Math.abs(pct) > tolerance && item.inStock) {
          warnPrices.push(`${item.shopProductName}: ${prev.price} → ${item.price} (${pct.toFixed(1)}%)`);
        }
        if (prev.price !== item.price) {
          const listingRow = existingListings.find((l) => l.id === existing.id);
          if (listingRow) {
            priceAlerts.push({
              productId: listingRow.productId,
              productSlug: listingRow.product.slug,
              productName: item.shopProductName,
              from: prev.price,
              to: item.price,
            });
          }
        }
        if (prev.inStock !== item.inStock) {
          await log(run.id, "INFO", `Stock change — ${item.shopProductName}: ${prev.inStock ? "in stock → OUT OF STOCK" : "out of stock → back in stock"}`);
        }
      }
      if (mode === "live") {
        await db.listing.update({
          where: { id: existing.id },
          data: { inStock: item.inStock, lastSeenAt: new Date(), url: item.sourceKind === "LIST_PAGE" || item.sourceKind === "CATEGORY_PAGE" || item.sourceKind === "API_ENDPOINT" ? undefined : item.url ?? undefined },
        });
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
          isPrimary: !item.sourceKind || item.sourceKind === "DETAIL_PAGE",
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
      await persistListingSource({
        shopId,
        productId: product?.id,
        item,
        status: "PENDING",
        origin: "DISCOVERED",
        kind: item.sourceKind,
        locatorType: item.locatorType,
        itemLocator: item.itemLocator,
      });
      await log(run.id, "INFO", product
        ? `New shop link discovered for "${product.name}" — queued for listing merge approval`
        : `New product discovered — "${item.shopProductName}" — queued for product approval`);
    }
  }

  // price records for brand-new listings (created above) are written here
  {
    const newListings = await db.listing.findMany({
      where: { shopId, priceRecords: { none: { recordedAt: today } } },
      select: { id: true, matchKey: true },
    });
    const itemByMatchKey = new Map(items.map((i) => [i.matchKey, i]));
    for (const l of newListings) {
      const item = itemByMatchKey.get(l.matchKey);
      if (!item) continue;
      await db.priceRecord.create({
        data: { listingId: l.id, price: item.price, inStock: item.inStock, recordedAt: today, source: snapshotSource, syncRunId: run.id, harvestAttemptId },
      });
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

  if (mode === "live") {
    const proof = shop.scheduleProofLimit > 0
      ? await processPendingPriceProofs(Math.min(20, shop.scheduleProofLimit)).catch(() => null)
      : null;
    if (proof?.processed) {
      await log(run.id, proof.failed ? "WARN" : "INFO", `Proof capture — processed ${proof.processed}, archived ${proof.archived}, locally captured ${proof.captured}, failed ${proof.failed}`);
    }
  }

  if (status === "SUCCESS" && warnPrices.length) status = "SUCCESS";
  message = mode === "simulation"
    ? `Simulation only — ${items.length} items, ${updated} test updates; not published and no alerts sent`
    : `${items.length} items → ${updated} published price updates${newListingCount ? `, ${newListingCount} new listings` : ""}${newProductCount ? `, ${newProductCount} new products` : ""}`;

  await finishRun(run.id, shopId, startedAt, { status, message, errors, items: items.length, matched, updated, newL: newListingCount, newP: newProductCount });
  invalidateMarketCache();
  return buildOutcome(run.id, shop, mode, { status, message, errors, items: items.length, matched, updated, newL: newListingCount, newP: newProductCount, persisted }, startedAt);
}

async function finishRun(
  runId: string,
  shopId: string,
  startedAt: Date,
  data: { status: string; message: string; errors: number; items?: number; matched?: number; updated?: number; newL?: number; newP?: number }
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
  const next = nextScheduledRun(shopId, finishedAt, data.status, schedule);
  await db.syncRun.update({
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
  await db.shop.update({
    where: { id: shopId },
    data: {
      lastSyncAt: finishedAt,
      lastSyncStatus: data.status,
      lastSyncMessage: data.message,
      nextSyncAt: next.nextSyncAt,
      scheduleRetryCount: next.scheduleRetryCount,
    },
  });
  await log(runId, "INFO", `Run finished in ${durationMs}ms — ${data.status}`);
}

function buildOutcome(
  runId: string,
  shop: { id: string; name: string },
  mode: "live" | "simulation",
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
  };
}

export async function runAllSync(countryId?: string, trigger: "MANUAL" | "SCHEDULED" = "MANUAL"): Promise<SyncOutcome[]> {
  const shops = await db.shop.findMany({
    where: {
      countryId,
      status: "ACTIVE",
      syncEnabled: true,
      ...(trigger === "SCHEDULED" ? { adapterMode: "live" } : {}),
    },
  });
  const results: SyncOutcome[] = [];
  for (const s of shops) {
    try {
      results.push(await runShopSync(s.id, trigger));
    } catch (e) {
      results.push({
        runId: "", shopId: s.id, shopName: s.name, status: "FAILED", itemsFound: 0,
        itemsMatched: 0, itemsUpdated: 0, itemsNew: 0, newProducts: 0, errorsCount: 1,
        durationMs: 0, message: (e as Error).message,
        mode: s.adapterMode === "simulation" ? "simulation" : "live",
        published: false,
      });
    }
  }
  return results;
}
