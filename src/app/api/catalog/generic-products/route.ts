import { NextRequest, NextResponse } from "next/server";
import { getCountry } from "@/lib/market";
import { getGenericProductCards } from "@/lib/generic-product";

export const dynamic = "force-dynamic";

const text = (params: URLSearchParams, key: string, max = 120) => (params.get(key) ?? "").trim().slice(0, max);
const number = (params: URLSearchParams, key: string) => { const raw = params.get(key); if (!raw) return undefined; const value = Number(raw); return Number.isFinite(value) ? value : undefined; };

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const country = await getCountry(text(params, "country") || "bd");
  if (!country) return NextResponse.json({ error: "Country not found" }, { status: 404 });
  const result = await getGenericProductCards(country.id, {
    q: text(params, "q"), category: text(params, "category"), sub: text(params, "sub"), shop: text(params, "shop"),
    brand: text(params, "brand"), unit: text(params, "unit"), minPrice: number(params, "min"), maxPrice: number(params, "max"),
    inStock: params.get("stock") === "1", hasCommunity: params.get("community") === "1", sort: text(params, "sort"),
    page: Math.max(1, number(params, "page") ?? 1), perPage: Math.min(60, Math.max(1, number(params, "perPage") ?? 24)),
  });
  return NextResponse.json(result, { headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
