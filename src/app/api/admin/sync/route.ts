import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { runAllSync, runShopSync } from "@/lib/sync";

// GET — sync run history (with logs) for /admin/sync
export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const sp = req.nextUrl.searchParams;
  const shopId = sp.get("shopId");
  const status = sp.get("status");
  const runId = sp.get("runId");
  const take = Math.min(100, Number(sp.get("take") ?? 30));

  const where: Record<string, unknown> = {};
  if (shopId) where.shopId = shopId;
  if (status) where.status = status;

  const runs = await db.syncRun.findMany({
    where,
    orderBy: { startedAt: "desc" },
    take,
    include: { shop: { include: { country: { select: { flag: true, slug: true } } } } },
  });

  let logs: { id: string; level: string; message: string; createdAt: string }[] = [];
  const targetRun = runId ? runId : runs[0]?.id;
  if (targetRun) {
    const rows = await db.syncLog.findMany({
      where: { runId: targetRun },
      orderBy: { createdAt: "asc" },
    });
    logs = rows.map((l) => ({ id: l.id, level: l.level, message: l.message, createdAt: l.createdAt.toISOString() }));
  }

  return NextResponse.json({
    runs: runs.map((r) => ({
      id: r.id,
      shopId: r.shopId,
      shopName: r.shop.name,
      countryFlag: r.shop.country.flag,
      countrySlug: r.shop.country.slug,
      trigger: r.trigger,
      status: r.status,
      adapter: r.adapter,
      mode: r.mode,
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt?.toISOString() ?? null,
      durationMs: r.durationMs,
      itemsFound: r.itemsFound,
      itemsMatched: r.itemsMatched,
      itemsUpdated: r.itemsUpdated,
      itemsNew: r.itemsNew,
      newProducts: r.newProducts,
      errorsCount: r.errorsCount,
      message: r.message,
    })),
    logs,
  });
}

// POST — trigger a sync run (single shop or all active shops)
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  try {
    const body = await req.json().catch(() => ({}));
    const shopId = body.shopId ? String(body.shopId) : null;
    const results = shopId
      ? [await runShopSync(shopId, "MANUAL")]
      : await runAllSync(body.countryId ? String(body.countryId) : undefined, "MANUAL");
    return NextResponse.json({ ok: true, results });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
