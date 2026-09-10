import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, canManageCountry } from "@/lib/auth";
import { invalidateMarketCache } from "@/lib/market";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const { id } = await params; const generic = await db.genericProduct.findUnique({ where: { id }, include: { categoryIdentity: { include: { categories: { select: { countryId: true } } } } } });
  if (!generic) return NextResponse.json({ error: "Generic product not found" }, { status: 404 });
  if (!(await Promise.all(generic.categoryIdentity.categories.map((category) => canManageCountry(admin, category.countryId)))).some(Boolean)) return NextResponse.json({ error: "Outside your country scope" }, { status: 403 });
  const body = await request.json().catch(() => ({})); const name = String(body.name ?? generic.name).trim(); const slug = String(body.slug ?? generic.slug).trim().toLowerCase();
  if (!name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return NextResponse.json({ error: "Name and slug are invalid" }, { status: 400 });
  let keywords = generic.keywords; if (body.keywords != null) { try { const parsed = typeof body.keywords === "string" ? JSON.parse(body.keywords) : body.keywords; if (!Array.isArray(parsed) || parsed.some((value) => typeof value !== "string")) throw new Error(); keywords = JSON.stringify(parsed.map((value) => value.trim()).filter(Boolean)); } catch { return NextResponse.json({ error: "Keywords must be a JSON string array" }, { status: 400 }); } }
  try { const updated = await db.genericProduct.update({ where: { id }, data: { name, slug, keywords, active: body.active == null ? generic.active : Boolean(body.active) } }); invalidateMarketCache(); return NextResponse.json({ ok: true, generic: { id: updated.id, name: updated.name, slug: updated.slug, active: updated.active } }); } catch { return NextResponse.json({ error: "Slug already exists in this category" }, { status: 409 }); }
}
