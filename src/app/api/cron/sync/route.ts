import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { enqueueImportJob } from "@/lib/import-queue";
import { timingSafeEqual } from "node:crypto";
import { isWithinScheduleWindow } from "@/lib/harvest/core/schedule";

let running = false;

function sameSecret(supplied: string, configured: string): boolean {
  const left = Buffer.from(supplied);
  const right = Buffer.from(configured);
  return left.length === right.length && timingSafeEqual(left, right);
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

    // Article feeds share the durable worker queue; the worker itself checks
    // per-feed due times and preserves the last trusted rows on failures.
    const articleCoordinator = coordinator;
    const articleJob = articleCoordinator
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
