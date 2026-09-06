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
      note: a.note, imageUrl: a.imageUrl, startsAt: a.startsAt?.toISOString() ?? null, endsAt: a.endsAt?.toISOString() ?? null, createdAt: a.createdAt.toISOString(),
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
  if (action === "create") {
    const title = String(body.title ?? "").trim();
    const contactEmail = String(body.contactEmail ?? "").trim();
    if (!title || !contactEmail || !String(body.placement ?? "")) return NextResponse.json({ error: "Title, placement and contact email are required" }, { status: 400 });
    const created = await db.ad.create({ data: {
      placement: String(body.placement), title: title.slice(0, 160), body: body.body ? String(body.body).slice(0, 4000) : null,
      ctaLabel: String(body.ctaLabel ?? "Learn more").slice(0, 80), link: String(body.link ?? "#").slice(0, 500), imageUrl: body.imageUrl ? String(body.imageUrl).slice(0, 500) : null,
      contactName: String(body.contactName ?? "Admin").slice(0, 160), contactEmail: contactEmail.slice(0, 320), contactPhone: body.contactPhone ? String(body.contactPhone).slice(0, 60) : null,
      note: body.note ? String(body.note).slice(0, 4000) : null, status: String(body.status ?? "PENDING"),
      startsAt: body.startsAt ? new Date(String(body.startsAt)) : null, endsAt: body.endsAt ? new Date(String(body.endsAt)) : null,
    } });
    return NextResponse.json({ ok: true, id: created.id });
  }
  const row = await db.ad.findUnique({ where: { id } });
  if (!row) return NextResponse.json({ error: "Ad not found" }, { status: 404 });

  if (action === "update") {
    const allowed = ["placement", "title", "body", "ctaLabel", "link", "imageUrl", "contactName", "contactEmail", "contactPhone", "note", "status"] as const;
    const data: Record<string, unknown> = {};
    for (const key of allowed) if (body[key] !== undefined) data[key] = body[key] === "" ? null : String(body[key]);
    if (body.title !== undefined && !String(body.title).trim()) return NextResponse.json({ error: "Title is required" }, { status: 400 });
    if (body.contactEmail !== undefined && !String(body.contactEmail).trim()) return NextResponse.json({ error: "Contact email is required" }, { status: 400 });
    if (data.title === null) delete data.title;
    if (data.contactEmail === null) delete data.contactEmail;
    if (body.startsAt !== undefined) data.startsAt = body.startsAt ? new Date(String(body.startsAt)) : null;
    if (body.endsAt !== undefined) data.endsAt = body.endsAt ? new Date(String(body.endsAt)) : null;
    await db.ad.update({ where: { id }, data });
  } else if (action === "approve") {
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
