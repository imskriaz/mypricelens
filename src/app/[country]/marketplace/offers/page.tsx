import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Wheat } from "lucide-react";
import { getCountry } from "@/lib/market";
import { getCurrentUser } from "@/lib/auth";
import { getExchange } from "@/lib/exchange";
import { ExchangeClient, SubmitSupplyButton } from "@/components/site/exchange-view";
import { MarketplaceTabs } from "@/components/site/section-nav";
import { AdSlot } from "@/components/site/ad-slot";
import { CountryFlag } from "@/components/site/country-flag";

type Params = { params: Promise<{ country: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  return {
    title: `Marketplace offers — ${country.name}`,
    description: `Live producer supply offers and transparent bidding in ${country.name}.`,
  };
}

export default async function MarketplaceOffersPage({ params }: Params) {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();

  const user = await getCurrentUser();
  const offers = await getExchange(country.slug, user?.id);

  return (
    <div className="space-y-4">
      <AdSlot placement="market-top" variant="banner" />
      <div>
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl">
          <Wheat className="size-5 text-amber-600" /> <CountryFlag flag={country.flag} code={country.code} slug={country.slug} /> Marketplace · Offers
        </h1>
        <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
          Producers list supply, buyers bid, and accepted offers become trackable orders.
        </p>
      </div>
      <MarketplaceTabs
        countrySlug={country.slug}
        active="offers"
        action={
          <SubmitSupplyButton
            countrySlug={country.slug}
            countryName={country.name}
            currencySymbol={country.currencySymbol}
            signedIn={Boolean(user)}
          />
        }
      />
      <ExchangeClient
        countrySlug={country.slug}
        countryName={country.name}
        currencySymbol={country.currencySymbol}
        initialOffers={offers}
        signedIn={Boolean(user)}
      />
    </div>
  );
}
