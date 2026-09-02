import { NextRequest, NextResponse } from "next/server";
import { getCountry, getCartSummary } from "@/lib/market";

// POST /api/cart/summary — fresh prices + per-shop basket totals for the
// country-level cart (stored client-side, no account needed).
// Body: { country: "bd", slugs: ["onion", ...] }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const country = await getCountry(String(body.country ?? ""));
    if (!country) return NextResponse.json({ error: "Invalid country" }, { status: 400 });
    const slugs = Array.isArray(body.slugs)
      ? body.slugs.map((s: unknown) => String(s)).slice(0, 60)
      : [];
    const summary = await getCartSummary(country, slugs);
    return NextResponse.json({
      currencySymbol: country.currencySymbol,
      ...summary,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
