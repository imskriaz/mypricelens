import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, canManageCountry } from "@/lib/auth";
import { invalidateMarketCache } from "@/lib/market";
import { reviewShopClaim } from "@/lib/dash";
import { isValidClock, isValidTimeZone } from "@/lib/harvest/core/schedule";

// PATCH — update shop status / sync settings from /admin/shops
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const scopeShop = await db.shop.findUnique({ where: { id }, select: { countryId: true } });
  if (!scopeShop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  if (!await canManageCountry(admin, scopeShop.countryId)) return NextResponse.json({ error: "This shop is outside your country scope" }, { status: 403 });

  if (body.action === "approveClaim" || body.action === "rejectClaim") {
    const result = await reviewShopClaim(id, body.action);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, status: result.status });
  }

  const current = await db.shop.findUnique({
    where: { id },
    select: { adapterKey: true, adapterMode: true, syncEnabled: true, harvestDefinition: { select: { enabled: true, adapterKey: true } } },
  });
  if (!current) return NextResponse.json({ error: "Shop not found" }, { status: 404 });

  const data: Record<string, unknown> = {};
  if (body.status != null && ["ACTIVE", "PENDING", "PAUSED", "REJECTED"].includes(String(body.status))) {
    data.status = String(body.status);
  }
  if (body.syncEnabled != null) {
    data.syncEnabled = Boolean(body.syncEnabled);
    data.nextSyncAt = body.syncEnabled ? new Date() : null;
    if (!body.syncEnabled) data.scheduleRetryCount = 0;
  }
  if (body.adapterMode != null && ["simulation", "live"].includes(String(body.adapterMode))) {
    data.adapterMode = String(body.adapterMode);
  }
  if (body.adapterKey != null) {
    const adapterKey = String(body.adapterKey).trim();
    if (!adapterKey || adapterKey.length > 120) return NextResponse.json({ error: "Adapter key must be 1-120 characters" }, { status: 400 });
    data.adapterKey = adapterKey;
  }
  if (body.adapterConfig != null) {
    if (typeof body.adapterConfig !== "object") return NextResponse.json({ error: "adapterConfig must be an object" }, { status: 400 });
    const raw = JSON.stringify(body.adapterConfig);
    if (raw.length > 20_000) return NextResponse.json({ error: "adapterConfig is too large" }, { status: 400 });
    data.adapterConfig = raw;
  }
  if (body.syncIntervalHours != null) {
    const h = Number(body.syncIntervalHours);
    if (!Number.isFinite(h) || h < 1 || h > 168) return NextResponse.json({ error: "Interval must be between 1 and 168 hours" }, { status: 400 });
    data.syncIntervalHours = Math.round(h);
  }
  if (body.scheduleTimezone != null) {
    const value = String(body.scheduleTimezone).trim();
    if (!isValidTimeZone(value)) return NextResponse.json({ error: "Choose a valid IANA timezone" }, { status: 400 });
    data.scheduleTimezone = value;
  }
  for (const field of ["scheduleWindowStart", "scheduleWindowEnd"] as const) {
    if (body[field] == null) continue;
    const value = String(body[field]);
    if (!isValidClock(value)) return NextResponse.json({ error: `${field} must use HH:mm` }, { status: 400 });
    data[field] = value;
  }
  const boundedIntegers = [
    ["scheduleJitterMinutes", 0, 180],
    ["scheduleMaxRetries", 0, 10],
    ["scheduleBackoffMinutes", 1, 1440],
    ["schedulePriority", 0, 100],
    ["scheduleProofLimit", 0, 20],
    ["scheduleMaxItems", 1, 500],
  ] as const;
  for (const [field, minimum, maximum] of boundedIntegers) {
    if (body[field] == null) continue;
    const value = Number(body[field]);
    if (!Number.isFinite(value) || value < minimum || value > maximum) {
      return NextResponse.json({ error: `${field} must be between ${minimum} and ${maximum}` }, { status: 400 });
    }
    data[field] = Math.round(value);
  }
  if (body.name != null) data.name = String(body.name).slice(0, 80);
  if (body.website != null) {
    const website = String(body.website).trim();
    try { new URL(website); } catch { return NextResponse.json({ error: "Website must be a valid URL" }, { status: 400 }); }
    data.website = website.slice(0, 500);
  }
  if (body.tagline != null) data.tagline = String(body.tagline).slice(0, 120);
  if (body.siteCategory != null) { const siteCategory = String(body.siteCategory); data.siteCategory = (["grocery", "groceries"].includes(siteCategory) ? "market" : siteCategory).slice(0, 40); }
  if (body.deliveryMode != null && ["FREE", "FIXED", "PER_KG", "PERCENT"].includes(String(body.deliveryMode))) data.deliveryMode = String(body.deliveryMode);
  for (const field of ["deliveryAmount", "deliveryMinOrder", "deliveryFreeOver"] as const) if (body[field] != null) data[field] = Number(body[field]);
  if (body.deliveryNote != null) data.deliveryNote = String(body.deliveryNote).slice(0, 300);
  if (body.color != null && /^#[0-9a-fA-F]{6}$/.test(String(body.color))) data.color = String(body.color);
  if (body.importWorkerId !== undefined) {
    const workerId = body.importWorkerId == null || String(body.importWorkerId).trim() === "" ? null : String(body.importWorkerId).trim();
    if (workerId) {
      const worker = await db.importWorker.findUnique({ where: { id: workerId }, select: { id: true } });
      if (!worker) return NextResponse.json({ error: "Importer worker is not registered" }, { status: 400 });
    }
    data.importWorkerId = workerId;
  }

  if (!Object.keys(data).length) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const nextMode = typeof data.adapterMode === "string" ? data.adapterMode : current.adapterMode;
  const nextAdapterKey = typeof data.adapterKey === "string" ? data.adapterKey : current.adapterKey;
  const nextSyncEnabled = typeof data.syncEnabled === "boolean" ? data.syncEnabled : current.syncEnabled;
  if (nextMode === "live" && nextSyncEnabled && (!current.harvestDefinition?.enabled || current.harvestDefinition.adapterKey !== nextAdapterKey)) {
    return NextResponse.json(
      { error: "Assign an enabled database importer definition matching this adapter before enabling sync." },
      { status: 400 },
    );
  }

  const shop = await db.shop.update({ where: { id }, data });
  invalidateMarketCache();
  return NextResponse.json({
    ok: true,
    shop: {
      id: shop.id,
      status: shop.status,
      syncEnabled: shop.syncEnabled,
      adapterMode: shop.adapterMode,
      syncIntervalHours: shop.syncIntervalHours,
      scheduleTimezone: shop.scheduleTimezone,
      scheduleWindowStart: shop.scheduleWindowStart,
      scheduleWindowEnd: shop.scheduleWindowEnd,
      scheduleJitterMinutes: shop.scheduleJitterMinutes,
      scheduleMaxRetries: shop.scheduleMaxRetries,
      scheduleBackoffMinutes: shop.scheduleBackoffMinutes,
      schedulePriority: shop.schedulePriority,
      scheduleProofLimit: shop.scheduleProofLimit,
      scheduleMaxItems: shop.scheduleMaxItems,
      nextSyncAt: shop.nextSyncAt?.toISOString() ?? null,
      importWorkerId: shop.importWorkerId,
    },
  });
}
