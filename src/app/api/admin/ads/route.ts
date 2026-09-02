import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { AD_PLACEMENTS } from "@/lib/ads";

// GET /api/admin/ads — all ads + placement overview
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const [rows, activeByPlacement] = await Promise.all([
    db.ad.findMany({ orderBy: [{ status: "asc" }, { createdAt: "desc" }] }),
    db.ad.groupBy({ by: ["placement"], where: { status: "ACTIVE" }, _count: { _all: true } }),
  ]);
  const active = new Map(activeByPlacement.map((g) => [g.placement, g._count._all]));
  return NextResponse.json({
    placements: AD_PLACEMENTS.map((p) => ({ ...p, activeAds: active.get(p.key) ?? 0 })),
    ads: rows.map((a) => ({
      id: a.id, placement: a.placement, title: a.title, body: a.body, ctaLabel: a.ctaLabel,
      link: a.link, status: a.status, impressions: a.impressions, clicks: a.clicks,
      contactName: a.contactName, contactEmail: a.contactEmail, contactPhone: a.contactPhone,
      note: a.note, createdAt: a.createdAt.toISOString(),
    })),
  });
}

// POST /api/admin/ads — approve / pause / resume / reject / delete
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const id = String(body.id ?? "");
  const action = String(body.action ?? "");
  const row = await db.ad.findUnique({ where: { id } });
  if (!row) return NextResponse.json({ error: "Ad not found" }, { status: 404 });

  if (action === "approve") {
    await db.ad.update({ where: { id }, data: { status: "ACTIVE", startsAt: row.startsAt ?? new Date() } });
  } else if (action === "pause") {
    await db.ad.update({ where: { id }, data: { status: "PAUSED" } });
  } else if (action === "reject") {
    await db.ad.update({ where: { id }, data: { status: "REJECTED" } });
  } else if (action === "delete") {
    await db.ad.delete({ where: { id } });
    return NextResponse.json({ ok: true, deleted: true });
  } else {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
