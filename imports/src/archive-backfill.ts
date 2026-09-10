import { createHash } from "node:crypto";
import { db } from "./db";
import { normalizeItem, parseAdapterConfig, tokens, unitsCompatible } from "./core/helpers";
import { PUBLISHED_PRICE_SOURCES } from "./price-provenance";
import { scrapeDocument, type ScrapeConfig, type ScrapeField } from "./scraper";

type Capture = { timestamp: string; original: string; digest: string; mimetype: string };
type ArchiveTarget = { url: string; kind: string; locatorType: string; itemLocator: string; fieldMap: string | null };
type PreviousObservation = { id: string | null; price: number; inStock: boolean; recordedAt: Date };

const cliArgs = process.argv.slice(2);
const args = new Set(cliArgs);
const apply = args.has("--apply");
const valueArg = (name: string) => cliArgs.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
const shopFilter = valueArg("--shop");

function boundedIntegerArg(name: string, fallback: number, maximum: number): number {
  const raw = valueArg(name);
  if (raw == null) return fallback;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 1) throw new Error(`${name} must be a positive integer`);
  return Math.min(maximum, parsed);
}

function dateArg(name: string): string | undefined {
  const raw = valueArg(name);
  if (raw == null) return undefined;
  const compact = raw.replace(/[^0-9]/g, "");
  if (compact.length < 4 || compact.length > 14) throw new Error(`${name} must contain 4 to 14 date digits`);
  return compact;
}

function sleep(ms: number) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function fetchWayback(url: string, accept: string): Promise<Response> {
  let lastError = "Wayback request failed";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { accept, "user-agent": "MyPriceLensArchiveBackfill/1.1 (+https://mypricelens.com)" },
        redirect: "follow",
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok) return response;
      lastError = `Wayback returned HTTP ${response.status}`;
      if (response.status !== 429 && response.status < 500) throw new Error(lastError);
      await response.body?.cancel();
      const retryAfter = Number(response.headers.get("retry-after") ?? 0);
      await sleep(Math.min(30_000, retryAfter > 0 ? retryAfter * 1_000 : attempt * 1_000));
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      if (attempt < 3) await sleep(attempt * 1_000);
    }
  }
  throw new Error(lastError);
}

function selectorMap(value: unknown): Partial<Record<ScrapeField, string>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const allowed = new Set<ScrapeField>(["name", "price", "unit", "brand", "url", "availability", "image", "description", "sku", "barcode", "category"]);
  return Object.fromEntries(Object.entries(value).filter(([key, field]) => allowed.has(key as ScrapeField) && typeof field === "string")) as Partial<Record<ScrapeField, string>>;
}

function mappingFromConfig(raw: string, sourceKind: string, fieldMap: string | null): ScrapeConfig {
  const config = parseAdapterConfig(raw);
  const preferred = sourceKind === "LIST_PAGE" || sourceKind === "CATEGORY_PAGE" ? config.categoryMapping : config.detailMapping;
  const source = (preferred && typeof preferred === "object" && !Array.isArray(preferred) ? preferred : {}) as Record<string, unknown>;
  const legacy = (config.detailSelectors && typeof config.detailSelectors === "object" && !Array.isArray(config.detailSelectors) ? config.detailSelectors : {}) as Record<string, unknown>;
  const override = parseAdapterConfig(fieldMap);
  const overrideSelectors = override.selectors && typeof override.selectors === "object" ? override.selectors : override;
  return {
    itemSelector: typeof override.itemSelector === "string" ? override.itemSelector : typeof source.itemSelector === "string" ? source.itemSelector : undefined,
    selectors: { ...selectorMap(source.selectors ?? legacy), ...selectorMap(overrideSelectors) },
  };
}

function captureDate(timestamp: string): Date | null {
  if (!/^\d{14}$/.test(timestamp)) return null;
  const parts = [timestamp.slice(0, 4), timestamp.slice(4, 6), timestamp.slice(6, 8), timestamp.slice(8, 10), timestamp.slice(10, 12), timestamp.slice(12, 14)].map(Number);
  const parsed = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5]));
  if (Number.isNaN(parsed.getTime()) || parsed.getUTCFullYear() !== parts[0] || parsed.getUTCMonth() !== parts[1] - 1 || parsed.getUTCDate() !== parts[2] || parsed.getUTCHours() !== parts[3] || parsed.getUTCMinutes() !== parts[4] || parsed.getUTCSeconds() !== parts[5]) return null;
  return parsed;
}

function utcDay(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function normalizeTargetUrl(raw: string): string {
  const value = new URL(raw);
  if (!/^https?:$/.test(value.protocol) || value.username || value.password) throw new Error("Archive target must be an HTTP(S) URL without credentials");
  value.hash = "";
  return value.toString();
}

function sameHost(left: string, right: string): boolean {
  const host = (raw: string) => new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
  try { return host(left) === host(right); } catch { return false; }
}

async function boundedText(response: Response, maxBytes = 2_000_000): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw new Error(`Response exceeds the ${Math.floor(maxBytes / 1_000_000)} MB limit`);
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await reader.cancel(); throw new Error(`Response exceeds the ${Math.floor(maxBytes / 1_000_000)} MB limit`); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

function parseCdxPage(payload: unknown): { captures: Capture[]; resumeKey?: string } {
  if (!Array.isArray(payload) || !Array.isArray(payload[0])) return { captures: [] };
  const header = payload[0].map(String);
  const required = ["urlkey", "timestamp", "original", "mimetype", "digest"];
  if (required.some((field) => !header.includes(field))) throw new Error("Wayback CDX returned an unexpected field layout");
  const at = (row: unknown[], key: string) => String(row[header.indexOf(key)] ?? "");
  const captures: Capture[] = [];
  let resumeKey: string | undefined;
  for (const value of payload.slice(1)) {
    if (!Array.isArray(value)) continue;
    if (value.length === 1 && typeof value[0] === "string" && value[0]) { resumeKey = value[0]; continue; }
    const timestamp = at(value, "timestamp");
    if (!/^\d{14}$/.test(timestamp)) continue;
    captures.push({ timestamp, original: at(value, "original"), mimetype: at(value, "mimetype"), digest: at(value, "digest") });
  }
  return { captures, resumeKey };
}

async function capturesFor(url: string, captureLimit: number, from?: string, to?: string): Promise<Capture[]> {
  const captures: Capture[] = [];
  const seenCaptures = new Set<string>();
  const seenResumeKeys = new Set<string>();
  let resumeKey: string | undefined;
  while (captures.length < captureLimit) {
    const query = new URLSearchParams({
      url,
      output: "json",
      fl: "urlkey,timestamp,original,statuscode,mimetype,digest",
      collapse: "digest",
      limit: String(Math.min(100, captureLimit - captures.length)),
      showResumeKey: "true",
    });
    query.append("filter", "statuscode:200");
    query.append("filter", "mimetype:(?:text/html|application/(?:json|ld\\+json))");
    if (from) query.set("from", from);
    if (to) query.set("to", to);
    if (resumeKey && (resumeKey.length > 1_000 || /[&#\r\n]/.test(resumeKey))) throw new Error("Wayback CDX returned an unsafe resumption key");
    // CDX returns an already percent-encoded resumption key. Appending it
    // verbatim avoids URLSearchParams encoding the percent signs a second time.
    const continuation = resumeKey ? `&resumeKey=${resumeKey}` : "";
    const response = await fetchWayback(`https://web.archive.org/cdx/search/cdx?${query}${continuation}`, "application/json");
    const page = parseCdxPage(JSON.parse(await boundedText(response, 1_000_000)) as unknown);
    for (const capture of page.captures) {
      if (!sameHost(url, capture.original)) continue;
      const key = `${capture.timestamp}\u0000${capture.original}\u0000${capture.digest}`;
      if (seenCaptures.has(key)) continue;
      seenCaptures.add(key);
      captures.push(capture);
      if (captures.length >= captureLimit) break;
    }
    if (!page.resumeKey || seenResumeKeys.has(page.resumeKey) || !page.captures.length) break;
    seenResumeKeys.add(page.resumeKey);
    resumeKey = page.resumeKey;
    await sleep(250);
  }
  return captures.sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

function nameScore(expected: string, observed: string): number {
  const wanted = tokens(expected).filter((token) => token.length >= 2);
  const got = new Set(tokens(observed));
  if (!wanted.length || !got.size) return 0;
  const overlap = wanted.filter((token) => got.has(token)).length;
  const coverage = overlap / wanted.length;
  const precision = overlap / got.size;
  return coverage * 0.75 + precision * 0.25;
}

async function inspectCapture(capture: Capture, mapping: ScrapeConfig, expectedName: string, expectedUnit: string, targetUrl: string) {
  const original = normalizeTargetUrl(capture.original);
  if (!sameHost(targetUrl, original)) throw new Error("Archived capture host does not match the approved listing source");
  const replayUrl = `https://web.archive.org/web/${capture.timestamp}id_/${original}`;
  const startedAt = Date.now();
  const response = await fetchWayback(replayUrl, "text/html,application/json;q=0.9,*/*;q=0.1");
  const finalUrl = new URL(response.url);
  if (finalUrl.hostname.toLowerCase() !== "web.archive.org" || !finalUrl.pathname.startsWith("/web/")) throw new Error("Wayback replay escaped the archive host");
  const contentType = response.headers.get("x-archive-orig-content-type") ?? response.headers.get("content-type") ?? capture.mimetype ?? "text/html";
  const html = await boundedText(response);
  if (/captcha|checking your browser|just a moment|access denied/i.test(html.slice(0, 5_000))) throw new Error("Archived capture is a challenge page");
  const page = scrapeDocument(html, original, mapping, contentType);
  const candidates = page.items.map((item) => normalizeItem(item, original)).filter((item): item is NonNullable<typeof item> => Boolean(item));
  const ranked = candidates
    .filter((item) => unitsCompatible(expectedUnit, item.unit))
    .map((item) => ({ item, score: nameScore(expectedName, item.shopProductName) }))
    .sort((left, right) => right.score - left.score);
  const best = ranked[0];
  if (!best || best.score < 0.6) throw new Error("Archived capture did not verify the product identity and unit");
  const archiveUrl = `https://web.archive.org/web/${capture.timestamp}/${original}`;
  const excerpt = JSON.stringify({ name: best.item.shopProductName, unit: best.item.unit ?? null, price: best.item.price, inStock: best.item.inStock, capturedAt: captureDate(capture.timestamp)?.toISOString(), archivedUrl: original });
  return { item: best.item, archiveUrl, excerpt, durationMs: Math.max(0, Date.now() - startedAt) };
}

function selectArchiveTarget(listing: {
  url: string | null;
  sources: Array<{ url: string; canonicalUrl: string; kind: string; locatorType: string | null; itemLocator: string | null; fieldMap: string | null; isPrimary: boolean }>;
}): ArchiveTarget | null {
  const ranked = listing.sources
    .map((source) => ({ source, score: (source.isPrimary ? 100 : 0) + (source.kind === "DETAIL_PAGE" ? 60 : source.kind === "API_ENDPOINT" ? 30 : 20) }))
    .sort((left, right) => right.score - left.score);
  // A canonical listing URL is normally the best historical product-page
  // target. A source overrides it only when an admin explicitly marked that
  // source primary, or when the shop exposes no detail URL at all.
  const selected = ranked[0]?.source && (ranked[0].source.isPrimary || !listing.url) ? ranked[0].source : undefined;
  const rawUrl = selected?.canonicalUrl || selected?.url || listing.url;
  if (!rawUrl) return null;
  const url = normalizeTargetUrl(rawUrl);
  return {
    url,
    kind: selected?.kind ?? "DETAIL_PAGE",
    locatorType: selected?.locatorType ?? "URL_PATTERN",
    itemLocator: selected?.itemLocator ?? new URL(url).pathname,
    fieldMap: selected?.fieldMap ?? null,
  };
}

function laterObservation(left: PreviousObservation | null, right: PreviousObservation | null): PreviousObservation | null {
  if (!left) return right;
  if (!right) return left;
  return left.recordedAt > right.recordedAt ? left : right;
}

async function main() {
  if (args.has("--help")) {
    console.log("Usage: npm run archive:backfill -- [--shop=key] [--from=YYYY...] [--to=YYYY...] [--limit=500] [--captures=40] [--apply]");
    return;
  }
  const listingLimit = boundedIntegerArg("--limit", 500, 10_000);
  const captureLimit = boundedIntegerArg("--captures", 40, 10_000);
  const from = dateArg("--from");
  const to = dateArg("--to");
  if (from && to && from.localeCompare(to) > 0) throw new Error("--from must not be later than --to");

  const listings = await db.listing.findMany({
    where: { status: "ACTIVE", product: { status: "ACTIVE" }, ...(shopFilter ? { shop: { OR: [{ key: shopFilter }, { slug: shopFilter }, { adapterKey: shopFilter }] } } : {}) },
    take: listingLimit,
    orderBy: [{ shopId: "asc" }, { id: "asc" }],
    include: {
      product: true,
      sources: { where: { status: "ACTIVE" }, select: { url: true, canonicalUrl: true, kind: true, locatorType: true, itemLocator: true, fieldMap: true, isPrimary: true } },
      shop: { include: { harvestDefinition: true } },
    },
  });
  const totals = { listings: listings.length, captures: 0, days: 0, replayFailures: 0, verified: 0, inserted: 0, changes: 0, predictedChanges: 0, skipped: 0, failed: 0 };
  const captureCache = new Map<string, Promise<Capture[]>>();

  for (const listing of listings) {
    const definition = listing.shop.harvestDefinition;
    let target: ArchiveTarget | null = null;
    try { target = selectArchiveTarget(listing); }
    catch (error) { totals.failed++; console.warn(`${listing.shop.key} ${listing.id}: ${error instanceof Error ? error.message : error}`); continue; }
    if (!definition || !target) { totals.skipped++; continue; }
    let captures: Capture[];
    try {
      let request = captureCache.get(target.url);
      if (!request) { request = capturesFor(target.url, captureLimit, from, to); captureCache.set(target.url, request); }
      captures = await request;
    } catch (error) {
      totals.failed++;
      console.warn(`${listing.shop.key} ${listing.id}: ${error instanceof Error ? error.message : error}`);
      await sleep(1_000);
      continue;
    }
    totals.captures += captures.length;
    const byDay = new Map<string, Capture[]>();
    for (const capture of captures) {
      const date = captureDate(capture.timestamp);
      if (!date) { totals.skipped++; continue; }
      const key = utcDay(date).toISOString();
      byDay.set(key, [...(byDay.get(key) ?? []), capture]);
    }
    totals.days += byDay.size;
    const mapping = mappingFromConfig(definition.config, target.kind, target.fieldMap);
    let plannedPrevious: PreviousObservation | null = null;

    for (const [dayKey, dailyCaptures] of [...byDay.entries()].sort(([left], [right]) => left.localeCompare(right))) {
      const day = new Date(dayKey);
      const existing = await db.priceRecord.findUnique({ where: { listingId_recordedAt: { listingId: listing.id, recordedAt: day } } });
      if (existing) {
        totals.skipped++;
        if ((PUBLISHED_PRICE_SOURCES as readonly string[]).includes(existing.source)) plannedPrevious = laterObservation(plannedPrevious, { id: existing.id, price: existing.price, inStock: existing.inStock, recordedAt: existing.recordedAt });
        continue;
      }

      let verified: Awaited<ReturnType<typeof inspectCapture>> | null = null;
      let selectedCapture: Capture | null = null;
      let lastError = "No replayable capture";
      // PriceRecord is daily. Prefer the latest verified capture from the day,
      // then fall back to an earlier replay if the latest one is unavailable.
      for (const capture of [...dailyCaptures].sort((left, right) => right.timestamp.localeCompare(left.timestamp))) {
        try {
          verified = await inspectCapture(capture, mapping, listing.shopProductName || listing.product.name, listing.product.unit, target.url);
          selectedCapture = capture;
          break;
        } catch (error) {
          totals.replayFailures++;
          lastError = error instanceof Error ? error.message : String(error);
        } finally {
          await sleep(1_000);
        }
      }
      if (!verified || !selectedCapture) {
        totals.failed++;
        console.warn(`${listing.shop.key} ${listing.id} ${dayKey.slice(0, 10)}: ${lastError}`);
        continue;
      }
      totals.verified++;

      // An archive capture can contain a stale/placeholder amount while the
      // item is unavailable. Keep the capture audit trail in the archive
      // workflow, but never turn that amount into a published PriceRecord;
      // the previous in-stock snapshot remains the last known supplier cost.
      if (!verified.item.inStock) {
        console.log(`${apply ? "APPLY" : "DRY"} ${listing.shop.key} ${listing.product.name} ${dayKey.slice(0, 10)} unavailable — no price snapshot`);
        continue;
      }

      const databasePrevious = await db.priceRecord.findFirst({
        where: { listingId: listing.id, recordedAt: { lt: day }, source: { in: [...PUBLISHED_PRICE_SOURCES] } },
        orderBy: { recordedAt: "desc" },
        select: { id: true, price: true, inStock: true, recordedAt: true },
      });
      const previous = laterObservation(databasePrevious, plannedPrevious);
      const isChange = Boolean(previous?.inStock && verified.item.inStock && previous.price !== verified.item.price);
      console.log(`${apply ? "APPLY" : "DRY"} ${listing.shop.key} ${listing.product.name} ${dayKey.slice(0, 10)} ${verified.item.price} ${verified.item.inStock ? "in" : "out"}${isChange ? " CHANGE" : ""}`);

      if (!apply) {
        if (isChange) totals.predictedChanges++;
        plannedPrevious = { id: null, price: verified.item.price, inStock: verified.item.inStock, recordedAt: day };
        continue;
      }

      const attemptFinishedAt = new Date();
      const evidenceSha256 = createHash("sha256").update(verified.excerpt).digest("hex");
      const result = await db.$transaction(async (tx) => {
        const collision = await tx.priceRecord.findUnique({ where: { listingId_recordedAt: { listingId: listing.id, recordedAt: day } } });
        if (collision) return { inserted: false, changed: false, observation: collision };
        const transactionalPrevious = await tx.priceRecord.findFirst({
          where: { listingId: listing.id, recordedAt: { lt: day }, source: { in: [...PUBLISHED_PRICE_SOURCES] } },
          orderBy: { recordedAt: "desc" },
        });
        const attempt = await tx.harvestAttempt.create({
          data: {
            shopId: listing.shopId,
            strategy: "ARCHIVE",
            status: "SUCCESS",
            requestedUrl: target.url,
            finalUrl: verified.archiveUrl,
            itemsFound: 1,
            responseHash: evidenceSha256,
            adapterVersion: `archive-backfill:${definition.version}`,
            durationMs: verified.durationMs,
            metadata: JSON.stringify({ source: "wayback-cdx", captureTimestamp: selectedCapture.timestamp, digest: selectedCapture.digest, mimetype: selectedCapture.mimetype }),
            startedAt: new Date(attemptFinishedAt.getTime() - verified.durationMs),
            finishedAt: attemptFinishedAt,
          },
        });
        const record = await tx.priceRecord.create({ data: { listingId: listing.id, price: verified.item.price, inStock: verified.item.inStock, recordedAt: day, source: "ARCHIVE", harvestAttemptId: attempt.id } });
        const changed = Boolean(transactionalPrevious?.inStock && record.inStock && transactionalPrevious.price !== record.price);
        if (changed && transactionalPrevious) {
          const capturedAt = captureDate(selectedCapture.timestamp)!;
          await tx.priceChangeLog.create({
            data: {
              shopId: listing.shopId,
              listingId: listing.id,
              priceRecordId: record.id,
              previousPriceRecordId: transactionalPrevious.id,
              harvestAttemptId: attempt.id,
              oldPrice: transactionalPrevious.price,
              newPrice: record.price,
              oldInStock: transactionalPrevious.inStock,
              newInStock: record.inStock,
              productUrl: target.url,
              sourceKind: target.kind,
              locatorType: target.locatorType,
              itemLocator: target.itemLocator,
              evidenceExcerpt: verified.excerpt,
              evidenceSha256,
              proofStatus: "ARCHIVED",
              archiveUrl: verified.archiveUrl,
              archiveAttempts: 0,
              archiveLastAttemptAt: attemptFinishedAt,
              archivedAt: capturedAt,
              createdAt: capturedAt,
            },
          });
        }
        return { inserted: true, changed, observation: record };
      });
      if (result.inserted) totals.inserted++; else totals.skipped++;
      if (result.changed) totals.changes++;
      plannedPrevious = laterObservation(plannedPrevious, { id: result.observation.id, price: result.observation.price, inStock: result.observation.inStock, recordedAt: result.observation.recordedAt });
    }
  }
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", ...totals }));
  if (!apply) console.log("No database rows were written. Re-run with --apply after reviewing the verified daily observations and predicted changes.");
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => db.$disconnect());
