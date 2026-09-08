import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canManageCountry, requireAdmin } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const body = await req.json().catch(() => ({})); const countryId = String(body.countryId ?? ""); const name = String(body.name ?? "").trim();
  if (!countryId || !name) return NextResponse.json({ error: "Country and name are required" }, { status: 400 });
  if (!await canManageCountry(admin, countryId)) return NextResponse.json({ error: "Country outside your scope" }, { status: 403 });
  const slug = String(body.slug || name).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  try { const category = await db.$transaction(async (tx) => { const canonical = await tx.categoryIdentity.upsert({ where: { slug }, create: { slug, name, emoji: String(body.emoji || "📦") }, update: {} }); return tx.category.create({ data: { canonicalCategoryId: canonical.id, countryId, name, slug, emoji: String(body.emoji || "📦"), origin: String(body.origin || "COMMUNITY"), status: ["ACTIVE", "PENDING", "HIDDEN"].includes(String(body.status)) ? String(body.status) : "PENDING" } }); }); return NextResponse.json({ ok: true, id: category.id }, { status: 201 }); }
  catch { return NextResponse.json({ error: "Category slug already exists in that country" }, { status: 409 }); }
}
