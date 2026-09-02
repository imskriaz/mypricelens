import { NextRequest, NextResponse } from "next/server";
import { clickAd } from "@/lib/ads";

// GET /api/ads/click?id=… — count the click and redirect to the target
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const ad = await clickAd(id);
  const target = ad?.link && /^https?:\/\//.test(ad.link) ? ad.link : "/";
  return NextResponse.redirect(target, 302);
}
