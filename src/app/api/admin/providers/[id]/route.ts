import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { reviewProviderClaim } from "@/lib/providers";
import { db } from "@/lib/db";
import { canManageCountry } from "@/lib/auth";

// POST /api/admin/providers/[id] — manage a provider directory entry:
//   verify      → mark the listing Verified (details checked by staff)
//   approveClaim → approve the pending owner claim
//   rejectClaim  → reject the pending claim
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireAdmin();
  if (!user) {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }
  try {
    const { id } = await params;
    const body = await req.json();
    const action = String(body.action ?? "");

    if (!(["verify", "approveClaim", "rejectClaim"] as string[]).includes(action)) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    const result = await reviewProviderClaim(id, action as "verify" | "approveClaim" | "rejectClaim");
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Could not update the provider" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(); if (!admin) return NextResponse.json({ error: "Admin only" }, { status: 403 });
  const { id } = await params; const current = await db.provider.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ error: "Provider not found" }, { status: 404 });
  if (!await canManageCountry(admin, current.countryId)) return NextResponse.json({ error: "Outside country scope" }, { status: 403 });
  const body = await req.json().catch(() => ({})); const data: Record<string, unknown> = {};
  for (const field of ["name", "slug", "type", "website", "description", "location", "contactEmail", "emoji", "status", "claimStatus"] as const) if (body[field] !== undefined) data[field] = body[field] == null ? null : String(body[field]).slice(0, 2000);
  if (body.verified !== undefined) data.verifiedAt = body.verified ? new Date() : null;
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  await db.provider.update({ where: { id }, data }); return NextResponse.json({ ok: true });
}
