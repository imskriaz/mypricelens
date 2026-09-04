import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getPublicActivity } from "@/lib/activity";
import { getExchange } from "@/lib/exchange";
import { getCountry, getProductCards, getShopsOverview } from "@/lib/market";
import { getProvidersByType } from "@/lib/providers";
import { listServices } from "@/lib/services";
import { getCommunityDirectory } from "@/lib/social";

const PROVIDER_TYPES = [
  "MANUFACTURER",
  "DISTRIBUTOR",
  "WHOLESALE",
  "FARM",
  "COLD_STORAGE",
  "TRANSPORT",
];

// One read model for native discovery screens. Every section comes from the
// same domain functions used by the website; this route owns no business data.
export async function GET(req: NextRequest) {
  const country = await getCountry(req.nextUrl.searchParams.get("country") ?? "bd");
  if (!country) return NextResponse.json({ error: "Country not found" }, { status: 404 });

  const user = await getCurrentUser();
  const [productResult, activity, people, shops, providers, services, offers] = await Promise.all([
    getProductCards(country, { sort: "trending", perPage: 36 }),
    getPublicActivity(country.id, country.slug, country.currencySymbol, 40),
    getCommunityDirectory(country.id, { limit: 40, viewerId: user?.id }),
    getShopsOverview(country),
    getProvidersByType(country.id, PROVIDER_TYPES),
    listServices({ countryId: country.id, limit: 60 }),
    getExchange(country.slug, user?.id),
  ]);

  return NextResponse.json(
    {
      country: {
        slug: country.slug,
        name: country.name,
        flag: country.flag,
        currency: country.currency,
        currencySymbol: country.currencySymbol,
      },
      products: productResult.items.map((item) => ({
        id: item.id,
        slug: item.slug,
        name: item.name,
        brand: item.brand,
        unit: item.unit,
        emoji: item.emoji,
        imageUrl: item.imageUrl,
        categoryName: item.subName ?? item.categoryName,
        bestPrice: item.bestPrice,
        bestShop: item.bestShop ? { name: item.bestShop.name } : null,
        bestInStock: item.bestInStock,
        providerCount: item.providerCount,
        dayPct: item.dayPct,
        weekPct: item.weekPct,
        consensusCount: item.consensus?.count ?? 0,
      })),
      activity,
      community: { people, shops, providers },
      services,
      offers,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
