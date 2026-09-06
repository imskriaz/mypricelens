import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const { kind } = await params; const body = await req.json().catch(() => ({})); const id = String(body.id ?? ""); if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  try {
    if (kind === "sources") await db.articleSource.update({ where: { id }, data: { ...(body.name != null ? { name: String(body.name).trim() } : {}), ...(body.feedUrl != null ? { feedUrl: String(body.feedUrl).trim() } : {}), ...(body.homepageUrl != null ? { homepageUrl: String(body.homepageUrl).trim() || null } : {}), ...(body.intervalHours != null ? { intervalHours: Math.max(1, Math.min(168, Number(body.intervalHours))) } : {}), ...(body.active != null ? { active: Boolean(body.active) } : {}) } });
    else if (kind === "articles") await db.harvestedArticle.update({ where: { id }, data: { ...(body.title != null ? { title: String(body.title).trim() } : {}), ...(body.summary != null ? { summary: String(body.summary).trim() || null } : {}), ...(body.url != null ? { url: String(body.url).trim() } : {}), ...(body.status != null && ["VISIBLE", "HIDDEN"].includes(String(body.status)) ? { status: String(body.status) } : {}) } });
    else if (kind === "posts") await db.communityPost.update({ where: { id }, data: { ...(body.title != null ? { title: String(body.title).trim() || null } : {}), ...(body.body != null ? { body: String(body.body).trim() } : {}), ...(body.status != null && ["VISIBLE", "HIDDEN"].includes(String(body.status)) ? { status: String(body.status) } : {}) } });
    else return NextResponse.json({ error: "Unknown content type" }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch { return NextResponse.json({ error: "Record not found or invalid" }, { status: 400 }); }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const { kind } = await params; const body = await req.json().catch(() => ({}));
  if (kind === "sources") { if (!body.countryId || !body.name || !body.feedUrl) return NextResponse.json({ error: "countryId, name and feedUrl are required" }, { status: 400 }); const row = await db.articleSource.create({ data: { countryId: String(body.countryId), name: String(body.name).trim(), feedUrl: String(body.feedUrl).trim(), homepageUrl: String(body.homepageUrl || "").trim() || null, intervalHours: Number(body.intervalHours || 6), active: body.active !== false } }); return NextResponse.json({ ok: true, id: row.id }, { status: 201 }); }
  if (kind === "articles" || kind === "posts") return NextResponse.json({ error: "New harvested records and posts are created by their ingestion workflows" }, { status: 400 });
  return NextResponse.json({ error: "Unknown content type" }, { status: 400 });
}
