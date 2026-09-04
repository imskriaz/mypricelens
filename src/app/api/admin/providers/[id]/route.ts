import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { reviewProviderClaim } from "@/lib/providers";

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
