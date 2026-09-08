import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canManageCountry, requireAdmin } from "@/lib/auth";
import { invalidateMarketCache } from "@/lib/market";
import { makeMatchKey, slugify } from "@/lib/matching";

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const body = await req.json().catch(() => ({})); const countryId = String(body.countryId ?? ""); const categoryId = String(body.categoryId ?? "");
  if (!countryId || !categoryId || !String(body.name ?? "").trim() || !String(body.unit ?? "").trim()) return NextResponse.json({ error: "Country, category, name, and unit are required" }, { status: 400 });
  if (!await canManageCountry(admin, countryId)) return NextResponse.json({ error: "Country outside your scope" }, { status: 403 });
  const category = await db.category.findFirst({ where: { id: categoryId, countryId, status: "ACTIVE" }, select: { id: true } });
  if (!category) return NextResponse.json({ error: "Choose an active category from this country" }, { status: 400 });
  const name = String(body.name).trim(); const unit = String(body.unit).trim(); const brand = String(body.brand || "").trim() || null;
  const matchKey = String(body.matchKey || makeMatchKey({ name, unit, brand })).trim().toLowerCase();
  const slug = slugify(String(body.slug || `${name}-${unit}`));
  try { const product = await db.$transaction(async (tx) => { const identity = await tx.productIdentity.upsert({ where: { canonicalKey: `product:${matchKey}` }, create: { canonicalKey: `product:${matchKey}`, canonicalName: name, canonicalBrand: brand, canonicalUnit: unit, mergeStatus: "CONFIRMED", mergeMethod: "MANUAL", reviewedById: admin.id, reviewedAt: new Date() }, update: { countryId: null } }); return tx.product.create({ data: { canonicalProductId: identity.id, countryId, categoryId, name, slug, unit, matchKey, emoji: String(body.emoji || "📦"), brand, description: String(body.description || "").trim() || null, note: String(body.note || "").trim() || null, imageUrl: String(body.imageUrl || "").trim() || null, origin: ["PROVIDER", "COMMUNITY"].includes(String(body.origin)) ? String(body.origin) : "PROVIDER", status: ["ACTIVE", "PENDING", "HIDDEN"].includes(String(body.status)) ? String(body.status) : "ACTIVE" } }); }); invalidateMarketCache(); return NextResponse.json({ ok: true, id: product.id }, { status: 201 }); }
  catch { return NextResponse.json({ error: "Product slug or reference already exists in that country" }, { status: 409 }); }
}
