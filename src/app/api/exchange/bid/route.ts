import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { placeBid } from "@/lib/exchange";

// POST /api/exchange/bid — place a bid on a producer offer
// Body: { offerId, price, quantity, message? }
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to bid — it takes one email code, no password", needAuth: true },
      { status: 401 }
    );
  }
  try {
    const body = await req.json();
    const result = await placeBid({
      userId: user.id,
      offerId: String(body.offerId ?? ""),
      price: Number(body.price),
      quantity: Number(body.quantity),
      message: body.message ? String(body.message) : undefined,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, bidId: result.bidId });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
