import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Wrench } from "lucide-react";
import { getCountry } from "@/lib/market";
import { listServices } from "@/lib/services";
import { MarketplaceTabs } from "@/components/site/section-nav";
import { ServicesList, SubmitServiceButton } from "@/components/site/market-view";
import { AdSlot } from "@/components/site/ad-slot";
import { CountryFlag } from "@/components/site/country-flag";

type Params = { params: Promise<{ country: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  return {
    title: `Marketplace services — ${country.name}`,
    description: `Compare provider services, rates, coverage, and minimums in ${country.name}.`,
  };
}

export default async function MarketplaceServicesPage({ params }: Params) {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();
  const services = await listServices({ countryId: country.id, limit: 80 });

  return (
    <div className="space-y-4">
      <AdSlot placement="market-top" variant="banner" />
      <div>
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl">
          <Wrench className="size-5 text-primary" /> <CountryFlag flag={country.flag} code={country.code} slug={country.slug} /> Marketplace · Services
        </h1>
        <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
          Compare provider services and send a real request without leaving the marketplace.
        </p>
      </div>
      <MarketplaceTabs countrySlug={country.slug} active="services" action={<SubmitServiceButton />} />
      <ServicesList services={services} countrySlug={country.slug} currencySymbol={country.currencySymbol} />
    </div>
  );
}
