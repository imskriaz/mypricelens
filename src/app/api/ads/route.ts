import { NextRequest, NextResponse } from "next/server";
import { serveAd } from "@/lib/ads";

// GET /api/ads?placement=cart-aside — serve the active ad for a placement
// (also counts the impression server-side)
export async function GET(req: NextRequest) {
  const placement = req.nextUrl.searchParams.get("placement") ?? "";
  if (!placement) return NextResponse.json({ ad: null });
  const ad = await serveAd(placement as never);
  return NextResponse.json({ ad }, { headers: { "cache-control": "no-store" } });
}
