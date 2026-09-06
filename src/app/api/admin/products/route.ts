import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canManageCountry, requireAdmin } from "@/lib/auth";
import { invalidateMarketCache } from "@/lib/market";

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const body = await req.json().catch(() => ({})); const countryId = String(body.countryId ?? ""); const categoryId = String(body.categoryId ?? "");
  if (!countryId || !categoryId || !String(body.name ?? "").trim() || !String(body.unit ?? "").trim()) return NextResponse.json({ error: "Country, category, name, and unit are required" }, { status: 400 });
  if (!await canManageCountry(admin, countryId)) return NextResponse.json({ error: "Country outside your scope" }, { status: 403 });
  try { const product = await db.product.create({ data: { countryId, categoryId, name: String(body.name).trim(), slug: String(body.slug || body.name).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), unit: String(body.unit).trim(), matchKey: String(body.matchKey || `${body.name}-${body.unit}`).trim().toLowerCase(), emoji: String(body.emoji || "📦"), brand: String(body.brand || "").trim() || null, description: String(body.description || "").trim() || null, note: String(body.note || "").trim() || null, imageUrl: String(body.imageUrl || "").trim() || null, origin: ["PROVIDER", "COMMUNITY"].includes(String(body.origin)) ? String(body.origin) : "PROVIDER", status: ["ACTIVE", "PENDING", "HIDDEN"].includes(String(body.status)) ? String(body.status) : "ACTIVE" } }); invalidateMarketCache(); return NextResponse.json({ ok: true, id: product.id }, { status: 201 }); }
  catch { return NextResponse.json({ error: "Product slug or reference already exists in that country" }, { status: 409 }); }
}
