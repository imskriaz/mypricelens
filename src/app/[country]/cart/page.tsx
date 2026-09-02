import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getCountry } from "@/lib/market";
import { getLang } from "@/lib/i18n-server";
import { CartClient } from "@/components/site/cart-view";

type Params = { params: Promise<{ country: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  return {
    title: `Cart — ${country.name}`,
    description: `Your ${country.name} price cart: best prices per item, per-shop basket totals and price movement — no account needed.`,
  };
}

export default async function CartPage({ params }: Params) {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();

  return (
    <CartClient
      countrySlug={country.slug}
      countryName={country.name}
      flag={country.flag}
      currencySymbol={country.currencySymbol}
      lang={await getLang()}
    />
  );
}
