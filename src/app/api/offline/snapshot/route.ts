import { NextRequest, NextResponse } from "next/server";
import { getCountry, getProductCards } from "@/lib/market";

// Deliberately public, presentation-neutral price snapshot for offline use.
// It contains no session-derived fields and is safe to share in a browser cache.
export async function GET(req: NextRequest) {
  const country = await getCountry(req.nextUrl.searchParams.get("country") ?? "bd");
  if (!country) return NextResponse.json({ error: "Country not found" }, { status: 404 });

  const { items } = await getProductCards(country, { sort: "trending", perPage: 12 });
  return NextResponse.json(
    {
      country: { slug: country.slug, name: country.name, flag: country.flag, currencySymbol: country.currencySymbol },
      fetchedAt: new Date().toISOString(),
      items: items.map((item) => ({
        slug: item.slug,
        name: item.name,
        emoji: item.emoji,
        unit: item.unit,
        price: item.bestPrice,
        shop: item.bestShop?.name ?? null,
      })),
    },
    { headers: { "cache-control": "public, max-age=60, stale-while-revalidate=86400" } },
  );
}
