import { NextRequest, NextResponse } from "next/server";
import { getCountry, searchProducts } from "@/lib/market";

export async function GET(req: NextRequest) {
  const countrySlug = req.nextUrl.searchParams.get("country") ?? "bd";
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const country = await getCountry(countrySlug);
  if (!country || !q.trim()) return NextResponse.json({ items: [] });
  const items = await searchProducts(country, q);
  return NextResponse.json({ items });
}
