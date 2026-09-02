import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { acceptBid, closeOffer } from "@/lib/exchange";

// POST /api/exchange/action — producer-side actions
// Body: { action: "acceptBid" | "closeOffer", bidId? | offerId? }
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  try {
    const body = await req.json();
    if (body.action === "acceptBid" && body.bidId) {
      const result = await acceptBid({ userId: user.id, bidId: String(body.bidId) });
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ ok: true });
    }
    if (body.action === "closeOffer" && body.offerId) {
      const result = await closeOffer({ userId: user.id, offerId: String(body.offerId) });
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
