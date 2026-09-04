import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { submitProviderClaim } from "@/lib/providers";

// POST /api/providers/claim — a signed-in user claims a provider directory
// entry (manufacturer, cold storage, distributor…). The claim lands as
// PENDING for staff review in /admin/sources → Directory, an email receipt
// is written to the outbox, and a PARTNERSHIP ticket opens the conversation.
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to claim a provider listing", needAuth: true }, { status: 401 });
  }
  try {
    const body = await req.json();
    const result = await submitProviderClaim(user, String(body.providerId ?? ""), String(body.note ?? ""));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, claimStatus: "PENDING", ticketId: result.ticketId });
  } catch {
    return NextResponse.json({ error: "Could not submit the claim" }, { status: 500 });
  }
}
