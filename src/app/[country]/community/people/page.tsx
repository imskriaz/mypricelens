import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BadgeCheck, Search, ShieldCheck, Users } from "lucide-react";
import { getCountry } from "@/lib/market";
import { getCommunityDirectory } from "@/lib/social";
import { CommunityGrid } from "@/components/site/community-grid";
import { makeT } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { getCurrentUser } from "@/lib/auth";
import { CommunityTabs } from "@/components/site/section-nav";
import { SubmitProviderButton } from "@/components/site/submit-provider-button";
import { CountryFlag } from "@/components/site/country-flag";

type Params = {
  params: Promise<{ country: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  return {
    title: `Community — price reporters (${country.name})`,
    description: `Meet the people reporting real prices in ${country.name} — trust levels, follower counts and public activity.`,
  };
}

export default async function CommunityPage({ params, searchParams }: Params) {
  const { country: slug } = await params;
  const sp = await searchParams;
  const country = await getCountry(slug);
  if (!country) notFound();
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q) ?? "";
  const lang = await getLang();
  const t = makeT(lang);
  const viewer = await getCurrentUser();

  const members = await getCommunityDirectory(country.id, { q, viewerId: viewer?.id });

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl">
            <Users className="size-5 text-primary" /> <CountryFlag flag={country.flag} code={country.code} slug={country.slug} /> Community · People
          </h1>
          <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Meet the people sharing local prices. Reporter badges reflect how often they contribute and how closely
            their prices match other reports. Follow members you find helpful.
          </p>
        </div>
        {/* search */}
        <form action={`/${country.slug}/community/people`} method="get" className="relative w-full max-w-56">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            name="q"
            defaultValue={q}
            placeholder="Search members…"
            className="h-9 w-full rounded-full border bg-card pl-8 pr-3 text-[13px] outline-none focus:border-primary/50"
            aria-label="Search members"
          />
        </form>
      </div>

      <CommunityTabs
        countrySlug={country.slug}
        active="people"
        action={<SubmitProviderButton type="shop" label="Add provider" />}
      />

      <CommunityGrid members={members} countrySlug={country.slug} />

      {/* how trust works */}
      <div className="grid gap-2 sm:grid-cols-3">
        {[
          { icon: <ShieldCheck className="size-4 text-emerald-600" />, title: "Trust is earned", body: "Reporter badges grow with regular contributions and prices that match what others report." },
          { icon: <BadgeCheck className="size-4 text-primary" />, title: "Public profiles", body: "Only public activity — report counts, listed products, followers. Never emails or phones." },
          { icon: <Users className="size-4 text-amber-600" />, title: "Follow who helps", body: "Following a member makes their reports easier to find — they get a notification, not your data." },
        ].map((s) => (
          <div key={s.title} className="flex gap-2.5 rounded-xl border bg-card p-3">
            <span className="mt-0.5 shrink-0">{s.icon}</span>
            <span>
              <span className="block text-[13px] font-semibold">{s.title}</span>
              <span className="block text-[11px] leading-relaxed text-muted-foreground">{s.body}</span>
            </span>
          </div>
        ))}
      </div>


      <p className="text-center text-[11px] text-muted-foreground">
        {t("common.viewAll")} community prices on any{" "}
        <Link href={`/${country.slug}/marketplace/products`} className="font-semibold text-primary hover:underline">
          product page
        </Link>
        .
      </p>
    </div>
  );
}
