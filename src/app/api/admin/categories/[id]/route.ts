import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, canManageCountry } from "@/lib/auth";
import { invalidateMarketCache } from "@/lib/market";

// PATCH — moderate a category: { status: ACTIVE | HIDDEN } (approve pending,
// or hide). Products sitting in a PENDING category start PENDING too —
// activating the category here activates those products as well.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const status = String(body.status ?? "");
  if (!["ACTIVE", "HIDDEN", "PENDING"].includes(status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const category = await db.category.findUnique({ where: { id } });
  if (!category) return NextResponse.json({ error: "Category not found" }, { status: 404 });
  if (!await canManageCountry(admin, category.countryId)) return NextResponse.json({ error: "This category is outside your country scope" }, { status: 403 });

  const data: Record<string, unknown> = { status };
  for (const field of ["name", "slug", "emoji", "origin"] as const) if (body[field] != null) data[field] = String(body[field]).trim();
  await db.category.update({ where: { id }, data });

  // activating a community category releases its PENDING products
  if (status === "ACTIVE" && category.status === "PENDING" && category.origin === "COMMUNITY") {
    await db.product.updateMany({ where: { categoryId: id, status: "PENDING" }, data: { status: "ACTIVE" } });
  }

  invalidateMarketCache();
  return NextResponse.json({ ok: true, status });
}
