import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ArrowRight, Building2, Factory, Network, Snowflake, Store, Truck, Users, Warehouse } from "lucide-react";
import { getCountry, getShopsOverview } from "@/lib/market";
import { getProvidersByType } from "@/lib/providers";
import { getCommunityDirectory } from "@/lib/social";
import { getCurrentUser } from "@/lib/auth";
import { CommunityTabs } from "@/components/site/section-nav";
import { SubmitProviderButton } from "@/components/site/submit-provider-button";
import { CountryFlag } from "@/components/site/country-flag";

type Params = { params: Promise<{ country: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  return country ? { title: `Community network — ${country.name}`, description: `People, shops, manufacturers, distributors, storage, wholesalers and transport providers in ${country.name}.` } : {};
}

export default async function CommunityOverviewPage({ params }: Params) {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();
  const viewer = await getCurrentUser();
  const [shops, manufacturers, distributors, wholesale, coldStorage, transport, people] = await Promise.all([
    getShopsOverview(country),
    getProvidersByType(country.id, ["MANUFACTURER"]),
    getProvidersByType(country.id, ["DISTRIBUTOR"]),
    getProvidersByType(country.id, ["WHOLESALE", "FARM"]),
    getProvidersByType(country.id, ["COLD_STORAGE"]),
    getProvidersByType(country.id, ["TRANSPORT"]),
    getCommunityDirectory(country.id, { limit: 8, viewerId: viewer?.id }),
  ]);
  const groups = [
    { value: "shops", label: "Shops", icon: Store, count: shops.length, detail: "Shops with price listings", tint: "text-emerald-600" },
    { value: "manufacturers", label: "Manufacturers", icon: Factory, count: manufacturers.length, detail: "Brands and makers", tint: "text-orange-600" },
    { value: "distributors", label: "Distributors", icon: Building2, count: distributors.length, detail: "Regional distribution", tint: "text-sky-600" },
    { value: "wholesale", label: "Wholesale & farms", icon: Warehouse, count: wholesale.length, detail: "Origins and depots", tint: "text-amber-600" },
    { value: "cold-storage", label: "Cold storage", icon: Snowflake, count: coldStorage.length, detail: "Storage and cold chain", tint: "text-cyan-600" },
    { value: "transport", label: "Transport", icon: Truck, count: transport.length, detail: "Movement and delivery", tint: "text-violet-600" },
  ];

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="relative overflow-hidden rounded-3xl border bg-card p-5 sm:p-7">
        <div className="absolute -right-16 -top-20 size-56 rounded-full bg-primary/10 blur-3xl" aria-hidden />
        <div className="relative max-w-2xl">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-primary"><Network className="size-3.5" /> Supply network</p>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl"><CountryFlag flag={country.flag} code={country.code} slug={country.slug} className="size-6" /> {country.name} Community</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Meet the people and organizations behind local prices—from the shelf back through distribution, storage, transport, and production.</p>
        </div>
      </div>

      <CommunityTabs countrySlug={country.slug} active="providers" action={<SubmitProviderButton type="shop" label="Add provider" />} />

      <section className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Provider network">
        {groups.map(({ value, label, icon: Icon, count, detail, tint }) => (
          <Link key={value} href={`/${country.slug}/community/${value}`} className="group flex items-center gap-3 rounded-2xl border bg-card p-4 transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md">
            <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl bg-muted ${tint}`}><Icon className="size-5" /></span>
            <span className="min-w-0 flex-1"><span className="block text-sm font-bold">{label}</span><span className="block text-[11px] text-muted-foreground">{count} · {detail}</span></span>
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </section>

      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="flex items-center gap-2 text-sm font-bold"><Users className="size-4 text-primary" /> Community voices</h2><p className="mt-0.5 text-[11px] text-muted-foreground">Active reporters whose public contributions help explain the market.</p></div>
          <Link href={`/${country.slug}/community/people`} className="shrink-0 text-xs font-semibold text-primary hover:underline">View people</Link>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {people.map((person) => <Link key={person.id} href={person.handle ? `/u/${person.handle}` : `/${country.slug}/community/people`} className="flex items-center gap-2 rounded-full border bg-background py-1.5 pl-1.5 pr-3 text-xs font-semibold hover:bg-accent"><span className="flex size-7 items-center justify-center rounded-full bg-muted" aria-hidden>{person.avatarEmoji}</span>{person.name}</Link>)}
          {!people.length ? <p className="text-xs text-muted-foreground">No public contributors yet.</p> : null}
        </div>
      </section>
    </div>
  );
}
