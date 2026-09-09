import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canManageCountry, requireAdmin } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const body = await req.json().catch(() => ({})); const countryId = String(body.countryId ?? ""); const name = String(body.name ?? "").trim(); const website = String(body.website ?? "").trim();
  if (!countryId || !name || !website) return NextResponse.json({ error: "Country, name, and website are required" }, { status: 400 });
  if (!await canManageCountry(admin, countryId)) return NextResponse.json({ error: "Country outside your scope" }, { status: 403 });
  const slug = String(body.slug || name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); const key = String(body.key || `${slug}-${countryId.slice(-6)}`).toLowerCase(); const requestedSiteCategory = String(body.siteCategory || "market");
  try { const shop = await db.shop.create({ data: { countryId, key, slug, name, website, color: String(body.color || "#0f766e"), tagline: String(body.tagline || "").trim() || null, siteCategory: ["grocery", "groceries"].includes(requestedSiteCategory) ? "market" : requestedSiteCategory, status: "PENDING", adapterMode: "simulation", syncEnabled: false } }); return NextResponse.json({ ok: true, id: shop.id }, { status: 201 }); }
  catch { return NextResponse.json({ error: "Shop key or slug already exists" }, { status: 409 }); }
}
