import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enqueueImportJob } from "@/lib/import-queue";
import { timingSafeEqual } from "node:crypto";
import { isWithinScheduleWindow } from "@/lib/harvest/core/schedule";
import { DEFAULT_ARTICLE_FEEDS, getSiteConfig } from "@/lib/config";

let running = false;

function sameSecret(supplied: string, configured: string): boolean {
  const left = Buffer.from(supplied);
  const right = Buffer.from(configured);
  return left.length === right.length && timingSafeEqual(left, right);
}

function articleSchedules(value: unknown): { country: string; url: string; intervalHours: number }[] {
  let parsed: unknown;
  try { parsed = JSON.parse(String(value ?? "")); } catch { parsed = null; }
  const rows = Array.isArray(parsed) ? parsed : DEFAULT_ARTICLE_FEEDS;
  return rows.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const record = raw as Record<string, unknown>;
    const country = String(record.country ?? "").trim().toLowerCase();
    let url: string;
    try {
      const parsedUrl = new URL(String(record.url ?? "").trim());
      if (!/^https?:$/.test(parsedUrl.protocol)) return [];
      url = parsedUrl.toString();
    } catch { return []; }
    const interval = Number(record.intervalHours);
    const intervalHours = Number.isFinite(interval) ? Math.min(168, Math.max(1, Math.round(interval))) : 6;
    return country ? [{ country, url, intervalHours }] : [];
  });
}

// Scheduler entrypoint for a platform cron (or an external worker). It runs
// only shops that are due according to their per-shop interval and records the
// same SCHEDULED sync history as the admin console.
export async function GET(req: NextRequest) {
  const supplied = req.headers.get("x-cron-secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!supplied) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const configured = process.env.CRON_SECRET?.trim();
  if (!configured) {
    return NextResponse.json({ error: "Scheduled sync is not configured" }, { status: 503 });
  }
  if (!sameSecret(supplied, configured)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (running) return NextResponse.json({ error: "Scheduled sync is already running" }, { status: 409 });
  running = true;

  try {
    const now = new Date();
    const shops = await db.shop.findMany({
      where: { status: "ACTIVE", syncEnabled: true, adapterMode: "live" },
      select: {
        id: true,
        name: true,
        syncIntervalHours: true,
        nextSyncAt: true,
        scheduleTimezone: true,
        scheduleWindowStart: true,
        scheduleWindowEnd: true,
        schedulePriority: true,
      },
      orderBy: [{ schedulePriority: "desc" }, { name: "asc" }],
    });
    const coordinator = await db.shop.findFirst({ where: { status: "ACTIVE", adapterMode: "live" }, select: { id: true } });
    const lastLiveRuns = shops.length
      ? await db.syncRun.findMany({
          where: { shopId: { in: shops.map((shop) => shop.id) }, mode: "live", operation: "PRICE_REFRESH" },
          select: { shopId: true, startedAt: true },
          distinct: ["shopId"],
          orderBy: [{ shopId: "asc" }, { startedAt: "desc" }],
        })
      : [];
    const lastLiveByShop = new Map(lastLiveRuns.map((run) => [run.shopId, run.startedAt]));
    const due = shops
      .filter((shop) => {
        const elapsedDue = !lastLiveByShop.has(shop.id)
          || now.getTime() - lastLiveByShop.get(shop.id)!.getTime() >= Math.max(1, shop.syncIntervalHours) * 3_600_000;
        const timeDue = shop.nextSyncAt ? shop.nextSyncAt <= now : elapsedDue;
        return timeDue && isWithinScheduleWindow(now, shop);
      })
      .sort((a, b) => b.schedulePriority - a.schedulePriority || (a.nextSyncAt?.getTime() ?? 0) - (b.nextSyncAt?.getTime() ?? 0))
      .slice(0, 20);

    // Control-plane only: this route queues durable work and returns. A
    // separately deployed worker owns every network and persistence step.
    const results = await Promise.all(due.map(async (shop) => {
      try {
        const { job, deduplicated } = await enqueueImportJob({ shopId: shop.id, trigger: "SCHEDULED", operation: "PRICE_REFRESH", priority: shop.schedulePriority });
        return { shopId: shop.id, shopName: shop.name, ok: true, status: job.status, jobId: job.id, deduplicated, message: "Price refresh queued" };
      } catch (error) {
        return { shopId: shop.id, shopName: shop.name, ok: false, error: error instanceof Error ? error.message : "Sync failed" };
      }
    }));

    // Avoid creating a durable no-op job on every scheduler tick. The worker
    // remains the authority for fetching/upserting; this is only a cheap due
    // check over configured and already-known sources.
    const articleCoordinator = coordinator;
    const articleConfig = await getSiteConfig();
    const configuredFeeds = articleSchedules(articleConfig["articles.feedSources"]);
    const knownArticleSources = articleConfig["articles.autoHarvestEnabled"] === true && configuredFeeds.length
      ? await db.articleSource.findMany({
          where: {
            active: true,
            feedUrl: { in: configuredFeeds.map((feed) => feed.url) },
            country: { slug: { in: [...new Set(configuredFeeds.map((feed) => feed.country))] } },
          },
          select: { feedUrl: true, lastFetchedAt: true, country: { select: { slug: true } } },
        })
      : [];
    const articleDue = articleConfig["articles.autoHarvestEnabled"] === true && configuredFeeds.some((feed) => {
      const source = knownArticleSources.find((row) => row.country.slug === feed.country && row.feedUrl === feed.url);
      return !source?.lastFetchedAt || now.getTime() - source.lastFetchedAt.getTime() >= feed.intervalHours * 3_600_000;
    });
    const articleJob = articleCoordinator && articleDue
      ? await enqueueImportJob({ shopId: articleCoordinator.id, trigger: "SCHEDULED", operation: "ARTICLE_HARVEST", payload: { force: false }, priority: 10 }).catch(() => null)
      : null;

    // FX is one daily worker-owned snapshot, shared by cross-country
    // comparison only. Never convert or rewrite native country prices.
    const latestFx = await db.exchangeRateSnapshot.findFirst({ orderBy: { observedAt: "desc" }, select: { observedAt: true } });
    const fxJob = coordinator && (!latestFx || now.getTime() - latestFx.observedAt.getTime() >= 20 * 3_600_000)
      ? await enqueueImportJob({ shopId: coordinator.id, trigger: "SCHEDULED", operation: "FX_REFRESH", payload: { baseCurrency: "USD" }, priority: 5 }).catch(() => null)
      : null;

    return NextResponse.json({ ok: true, checked: shops.length, due: due.length, queued: results.filter((result) => result.ok).length, articleJobId: articleJob?.job.id ?? null, fxJobId: fxJob?.job.id ?? null, results });
  } finally { running = false; }
}
