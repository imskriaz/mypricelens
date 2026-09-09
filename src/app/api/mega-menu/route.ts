import { NextRequest, NextResponse } from "next/server";
import { getCountry, getMegaMenuData } from "@/lib/market";

export async function GET(req: NextRequest) {
  const country = await getCountry(req.nextUrl.searchParams.get("country") ?? "bd");
  if (!country) return NextResponse.json({ error: "Country not found" }, { status: 404 });
  const mega = await getMegaMenuData(country);
  return NextResponse.json(mega, {
    headers: { "cache-control": "public, max-age=15, stale-while-revalidate=45" },
  });
}
