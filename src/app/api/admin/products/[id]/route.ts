import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, canManageCountry } from "@/lib/auth";
import { invalidateMarketCache } from "@/lib/market";

// POST — moderate a canonical product (community submissions, hidden items, etc.)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  const product = await db.product.findUnique({ where: { id } });
  if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  if (!await canManageCountry(admin, product.countryId)) return NextResponse.json({ error: "This product is outside your country scope" }, { status: 403 });

  const map: Record<string, string> = {
    activate: "ACTIVE",
    hide: "HIDDEN",
    pending: "PENDING",
  };
  const status = map[action];
  if (!status) return NextResponse.json({ error: "action must be activate, hide or pending" }, { status: 400 });

  await db.product.update({ where: { id }, data: { status } });
  invalidateMarketCache();
  return NextResponse.json({ ok: true, status });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const { id } = await params; const body = await req.json().catch(() => ({}));
  const product = await db.product.findUnique({ where: { id } });
  if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
  if (!await canManageCountry(admin, product.countryId)) return NextResponse.json({ error: "This product is outside your country scope" }, { status: 403 });
  const data: Record<string, unknown> = {};
  for (const field of ["name", "slug", "unit", "matchKey", "emoji", "brand", "description", "note", "imageUrl"] as const) if (body[field] != null) data[field] = String(body[field]).trim() || (field === "brand" || field === "description" || field === "note" || field === "imageUrl" ? null : "");
  if (body.status != null && ["ACTIVE", "PENDING", "HIDDEN"].includes(String(body.status))) data.status = String(body.status);
  if (body.origin != null && ["PROVIDER", "COMMUNITY"].includes(String(body.origin))) data.origin = String(body.origin);
  if (body.countryId != null && String(body.countryId) !== product.countryId) {
    return NextResponse.json({ error: "A product cannot be moved between countries. Create the country product and map both to one shared identity." }, { status: 409 });
  }
  if (body.categoryId != null) {
    const categoryId = String(body.categoryId);
    const category = await db.category.findFirst({ where: { id: categoryId, countryId: product.countryId, status: "ACTIVE" }, select: { id: true } });
    if (!category) return NextResponse.json({ error: "Choose an active category from this product's country" }, { status: 400 });
    data.categoryId = categoryId;
  }
  const updated = await db.product.update({ where: { id }, data }); invalidateMarketCache();
  return NextResponse.json({ ok: true, id: updated.id });
}
