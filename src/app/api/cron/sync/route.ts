import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { runShopSync } from "@/lib/sync";
import { runArticleHarvest } from "@/lib/articles";
import { deliverQueuedEmails } from "@/lib/email";
import { timingSafeEqual } from "node:crypto";
import { isWithinScheduleWindow } from "@/lib/harvest/core/schedule";
import { mapConcurrent } from "@/lib/harvest/core/helpers";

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
      take: 100,
    });
    const lastLiveRuns = shops.length
      ? await db.syncRun.findMany({
          where: { shopId: { in: shops.map((shop) => shop.id) }, mode: "live" },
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

    // Each shop can perform a few bounded HTTP requests internally. Keeping
    // provider concurrency at two prevents a scheduled tick from launching a
    // browser/request storm while still allowing independent shops to progress.
    const results = await mapConcurrent(due, 2, async (shop) => {
      try {
        const result = await runShopSync(shop.id, "SCHEDULED");
        return { shopId: shop.id, shopName: shop.name, ok: true, status: result.status, runId: result.runId, message: result.message };
      } catch (error) {
        return { shopId: shop.id, shopName: shop.name, ok: false, error: error instanceof Error ? error.message : "Sync failed" };
      }
    });
    const email = await deliverQueuedEmails(25);
    const articles = await runArticleHarvest();

    return NextResponse.json({ ok: true, checked: shops.length, due: due.length, processed: results.length, results, email, articles });
  } finally { running = false; }
}
