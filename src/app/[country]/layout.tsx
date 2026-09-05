import { notFound } from "next/navigation";
import { getCountry } from "@/lib/market";
import { SiteFrame } from "@/components/site/site-frame";

export default async function CountryLayout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ country: string }>;
}) {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();
  return <SiteFrame country={country}>{children}</SiteFrame>;
}
