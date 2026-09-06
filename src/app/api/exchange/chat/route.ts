import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listOfferChat, sendOfferMessage } from "@/lib/offer-chat";

// Offer chat is a private, authenticated buyer ↔ producer thread.
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to open offer chat", needAuth: true }, { status: 401 });
  const offerId = request.nextUrl.searchParams.get("offerId")?.trim() ?? "";
  const conversationId = request.nextUrl.searchParams.get("conversationId")?.trim() || undefined;
  if (!offerId) return NextResponse.json({ error: "Offer is required" }, { status: 400 });
  const result = await listOfferChat(user.id, offerId, conversationId);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to send offer messages", needAuth: true }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const result = await sendOfferMessage({
    userId: user.id,
    offerId: String(body.offerId ?? "").trim(),
    conversationId: body.conversationId ? String(body.conversationId).trim() : undefined,
    participantId: body.participantId ? String(body.participantId).trim() : undefined,
    body: String(body.message ?? body.body ?? ""),
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
