import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { invalidateMarketCache } from "@/lib/market";
import { reviewShopClaim } from "@/lib/dash";

// PATCH — update shop status / sync settings from /admin/shops
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  if (body.action === "approveClaim" || body.action === "rejectClaim") {
    const result = await reviewShopClaim(id, body.action);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, status: result.status });
  }

  const data: Record<string, unknown> = {};
  if (body.status != null && ["ACTIVE", "PENDING", "PAUSED", "REJECTED"].includes(String(body.status))) {
    data.status = String(body.status);
  }
  if (body.syncEnabled != null) data.syncEnabled = Boolean(body.syncEnabled);
  if (body.adapterMode != null && ["simulation", "live"].includes(String(body.adapterMode))) {
    data.adapterMode = String(body.adapterMode);
  }
  if (body.adapterConfig != null) {
    if (typeof body.adapterConfig !== "object") return NextResponse.json({ error: "adapterConfig must be an object" }, { status: 400 });
    const raw = JSON.stringify(body.adapterConfig);
    if (raw.length > 20_000) return NextResponse.json({ error: "adapterConfig is too large" }, { status: 400 });
    data.adapterConfig = raw;
  }
  if (body.syncIntervalHours != null) {
    const h = Number(body.syncIntervalHours);
    if (isFinite(h) && h >= 1 && h <= 168) data.syncIntervalHours = Math.round(h);
  }
  if (body.name != null) data.name = String(body.name).slice(0, 80);
  if (body.tagline != null) data.tagline = String(body.tagline).slice(0, 120);
  if (body.color != null && /^#[0-9a-fA-F]{6}$/.test(String(body.color))) data.color = String(body.color);

  if (!Object.keys(data).length) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const shop = await db.shop.update({ where: { id }, data });
  invalidateMarketCache();
  return NextResponse.json({ ok: true, shop: { id: shop.id, status: shop.status, syncEnabled: shop.syncEnabled, adapterMode: shop.adapterMode, syncIntervalHours: shop.syncIntervalHours } });
}
