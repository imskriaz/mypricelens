import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getExchange, createOffer } from "@/lib/exchange";

// GET /api/exchange?country=bd — open producer offers with bids
export async function GET(req: NextRequest) {
  const country = req.nextUrl.searchParams.get("country") ?? "";
  const user = await getCurrentUser();
  const offers = await getExchange(country, user?.id);
  return NextResponse.json({ offers });
}

// POST /api/exchange — create a supply offer (producers)
// Body: { country, title, unit, quantity, askingPrice, note?, location?, productSlug? }
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to list supply — it takes one email code, no password", needAuth: true },
      { status: 401 }
    );
  }
  try {
    const body = await req.json();
    const result = await createOffer({
      userId: user.id,
      countrySlug: String(body.country ?? ""),
      title: String(body.title ?? ""),
      unit: String(body.unit ?? "kg"),
      quantity: Number(body.quantity),
      askingPrice: Number(body.askingPrice),
      note: body.note ? String(body.note) : undefined,
      location: body.location ? String(body.location) : undefined,
      productSlug: body.productSlug ? String(body.productSlug) : undefined,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, id: result.id });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
