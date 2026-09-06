import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, canManageCountry } from "@/lib/auth";
import { slugify } from "@/lib/matching";

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Admin only" }, { status: 403 });
  const body = await req.json().catch(() => ({})); const countryId = String(body.countryId ?? "");
  if (!countryId || !await canManageCountry(admin, countryId)) return NextResponse.json({ error: "Choose a country in your scope" }, { status: 400 });
  const name = String(body.name ?? "").trim(); if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });
  const slug = slugify(String(body.slug ?? name)) || `provider-${Date.now()}`;
  const created = await db.provider.create({ data: { countryId, name: name.slice(0, 160), slug, type: String(body.type ?? "MANUFACTURER"), website: String(body.website ?? ""), description: body.description ? String(body.description) : null, location: body.location ? String(body.location) : null, contactEmail: body.contactEmail ? String(body.contactEmail) : null, emoji: String(body.emoji ?? "🏭"), status: String(body.status ?? "ACTIVE"), claimStatus: body.claimStatus ? String(body.claimStatus) : null, verifiedAt: body.verified ? new Date() : null } });
  return NextResponse.json({ ok: true, id: created.id }, { status: 201 });
}
