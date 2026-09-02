import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getCountry } from "@/lib/market";
import { getCurrentUser } from "@/lib/auth";
import { getExchange } from "@/lib/exchange";
import { listServices, getMarketServicesSnapshot } from "@/lib/services";
import { getLang } from "@/lib/i18n-server";
import { MarketClient } from "@/components/site/market-view";
import { AdSlot } from "@/components/site/ad-slot";

type Params = {
  params: Promise<{ country: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  return {
    title: `Market — supply offers & services (${country.name})`,
    description: `Farmers list supply, transport and cold-storage providers list services — transparent price discovery in ${country.name}, side by side with retail price tracking.`,
  };
}

export default async function MarketPage({ params, searchParams }: Params) {
  const { country: slug } = await params;
  const sp = await searchParams;
  const country = await getCountry(slug);
  if (!country) notFound();

  const user = await getCurrentUser();
  const tab = (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab) === "services" ? "services" : "offers";

  const [offers, services, snap] = await Promise.all([
    getExchange(country.slug, user?.id),
    listServices({ limit: 40 }),
    getMarketServicesSnapshot(),
  ]);

  return (
    <div className="space-y-4">
      <AdSlot placement="market-top" variant="banner" />
      <MarketClient
        countrySlug={country.slug}
        countryName={country.name}
        flag={country.flag}
        currencySymbol={country.currencySymbol}
        initialOffers={offers}
        initialServices={services}
        servicesSnapshot={snap}
        signedIn={!!user}
        tab={tab}
        lang={await getLang()}
      />
    </div>
  );
}
