import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, canManageCountry } from "@/lib/auth";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const { id } = await params; const claim = await db.shopClaim.findUnique({ where: { id }, include: { shop: { select: { countryId: true } } } });
  if (!claim) return NextResponse.json({ error: "Claim not found" }, { status: 404 });
  if (!await canManageCountry(admin, claim.shop.countryId)) return NextResponse.json({ error: "Outside country scope" }, { status: 403 });
  const body = await req.json().catch(() => ({})); const data: Record<string, unknown> = {};
  if (body.status !== undefined && ["PENDING", "APPROVED", "REJECTED"].includes(String(body.status))) data.status = String(body.status);
  if (body.note !== undefined) data.note = body.note == null ? null : String(body.note).slice(0, 2000);
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  await db.shopClaim.update({ where: { id }, data }); return NextResponse.json({ ok: true });
}
