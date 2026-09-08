import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminCountryIds, requireAdmin } from "@/lib/auth";
import { enqueueImportJob } from "@/lib/import-queue";
import { parseImportOperation } from "@/lib/import-contract";

// GET — sync run history (with logs) for /admin/sync
export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const sp = req.nextUrl.searchParams;
  const shopId = sp.get("shopId");
  const status = sp.get("status");
  const runId = sp.get("runId");
  const requestedTake = Number(sp.get("take") ?? 30);
  const take = Number.isFinite(requestedTake) ? Math.max(1, Math.min(100, Math.floor(requestedTake))) : 30;
  const countryIds = await getAdminCountryIds(admin);

  const where: Record<string, unknown> = {};
  if (shopId) where.shopId = shopId;
  if (status) where.status = status;
  if (countryIds) where.shop = { countryId: { in: countryIds } };

  const runs = await db.syncRun.findMany({
    where,
    orderBy: { startedAt: "desc" },
    take,
    include: { shop: { include: { country: { select: { flag: true, slug: true } } } } },
  });

  let logs: { id: string; level: string; message: string; createdAt: string }[] = [];
  const targetRun = runId ? runId : runs[0]?.id;
  // Never expose logs for an arbitrary run id. Resolve the requested run
  // through the same country-scoped query before loading its child rows.
  const authorizedRun = targetRun
    ? await db.syncRun.findFirst({ where: { id: targetRun, ...(countryIds ? { shop: { countryId: { in: countryIds } } } : {}) }, select: { id: true } })
    : null;
  if (authorizedRun) {
    const rows = await db.syncLog.findMany({
      where: { runId: authorizedRun.id },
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
      operation: r.operation,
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
    workers: (await db.importWorker.findMany({
      orderBy: { lastHeartbeatAt: "desc" },
      select: { id: true, name: true, hostname: true, version: true, status: true, capabilities: true, maxConcurrency: true, dashboardUrl: true, lastHeartbeatAt: true, lastJobAt: true, startedAt: true, lastError: true, shops: { select: { id: true, name: true, key: true } } },
    })).map((worker) => ({ ...worker, lastHeartbeatAt: worker.lastHeartbeatAt.toISOString(), lastJobAt: worker.lastJobAt?.toISOString() ?? null, startedAt: worker.startedAt.toISOString(), shops: worker.shops })),
    jobs: (await db.importJob.findMany({
      where: countryIds ? { shop: { countryId: { in: countryIds } } } : undefined,
      include: { shop: { select: { name: true, country: { select: { flag: true } } } }, assignedWorker: { select: { id: true, name: true, status: true, lastHeartbeatAt: true } } },
      orderBy: { createdAt: "desc" },
      take: 30,
    })).map((job) => ({ id: job.id, shopId: job.shopId, shopName: job.shop.name, countryFlag: job.shop.country.flag, operation: job.operation, trigger: job.trigger, status: job.status, attempts: job.attempts, maxAttempts: job.maxAttempts, scheduledFor: job.scheduledFor.toISOString(), createdAt: job.createdAt.toISOString(), error: job.error, assignedWorker: job.assignedWorker ? { ...job.assignedWorker, lastHeartbeatAt: job.assignedWorker.lastHeartbeatAt.toISOString() } : null })),
  });
}

// POST — trigger a sync run (single shop or all active shops)
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  try {
    const body = await req.json().catch(() => ({}));
    const shopId = body.shopId ? String(body.shopId) : null;
    const operation = parseImportOperation(body.operation, "PRICE_REFRESH");
    const countryIds = await getAdminCountryIds(admin);
    const requestedCountryId = body.countryId ? String(body.countryId) : null;
    if (requestedCountryId && countryIds && !countryIds.includes(requestedCountryId)) {
      return NextResponse.json({ error: "This country is outside your admin scope" }, { status: 403 });
    }
    const shops = await db.shop.findMany({
      where: {
        ...(shopId ? { id: shopId } : {}),
        ...(requestedCountryId ? { countryId: requestedCountryId } : countryIds ? { countryId: { in: countryIds } } : {}),
        status: "ACTIVE",
        adapterMode: "live",
        ...(operation === "FX_REFRESH" ? {} : { harvestDefinition: { is: { enabled: true } } }),
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    if (shopId && !shops.length) return NextResponse.json({ error: "Shop is unavailable, outside your scope, or has no enabled importer definition" }, { status: 404 });
    const selectedShops = operation === "FX_REFRESH" ? shops.slice(0, 1) : shops;
    const queued = await Promise.all(selectedShops.map(async (shop) => ({ shop, ...(await enqueueImportJob({ shopId: shop.id, trigger: "MANUAL", operation })) })));
    const label = operation === "PRICE_REFRESH" ? "Price refresh" : operation === "CATALOG_DISCOVERY" ? "Catalog discovery" : "Exchange-rate refresh";
    return NextResponse.json({ ok: true, operation, jobs: queued.map(({ shop, job, deduplicated }) => ({ id: job.id, shopId: shop.id, shopName: shop.name, status: job.status, operation: job.operation, deduplicated })), results: queued.map(({ shop, job }) => ({ runId: "", shopId: shop.id, shopName: shop.name, status: job.status, message: `${label} queued`, operation })) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
