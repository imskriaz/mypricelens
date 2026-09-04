import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  Boxes, ExternalLink, Factory, MapPin, Mail, RefreshCw, Snowflake, Store, Truck, Warehouse, Building2,
} from "lucide-react";
import { getCountry, getShopsOverview } from "@/lib/market";
import { getProvidersByType, PROVIDER_TABS, isValidProviderTab, providerTypeLabel } from "@/lib/providers";
import { getCurrentUser } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { StatusBadge } from "@/components/site/shared";
import { ClaimButton, VerifiedBadge } from "@/components/site/claim-button";
import { SubmitProviderButton } from "@/components/site/submit-provider-button";
import { CommunityTabs } from "@/components/site/section-nav";
import { ProviderProfile } from "@/components/site/provider-profile";
import { getProviderPage } from "@/lib/services";
import { cn } from "@/lib/utils";

type Params = {
  params: Promise<{ country: string; section: string }>;
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug, section } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  if (!isValidProviderTab(section)) {
    const provider = await getProviderPage(country.id, section);
    if (!provider) return {};
    return {
      title: `${provider.name} — ${providerTypeLabel(provider.type)} (${country.name})`,
      description: provider.description ?? `${provider.name} services, coverage, and contact details.`,
    };
  }
  return {
    title: `Community providers — ${country.name}`,
    description: `Everyone in ${country.name}'s marketplace and supply network in one place: tracked shops, manufacturers, distributors, storage, wholesalers, transport providers and services.`,
  };
}

// compact one-row tab bar — tabs left, context right
function ProviderTabs({ countrySlug, tab }: { countrySlug: string; tab: string }) {
  return (
    <div className="overflow-x-auto pb-1">
      <nav className="flex w-max gap-0.5 rounded-full border bg-card p-0.5" aria-label="Provider types">
        {PROVIDER_TABS.map((t) => (
          <Link
            key={t.value}
            href={`/${countrySlug}/community/${t.value}`}
            aria-current={tab === t.value ? "page" : undefined}
            title={t.label}
            className={cn(
              "flex size-9 items-center justify-center rounded-full text-[12px] font-medium sm:size-auto sm:min-h-9 sm:gap-1.5 sm:px-3",
              tab === t.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
            )}
          >
            <span aria-hidden>{t.emoji}</span><span className="sr-only sm:not-sr-only">{t.label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

export default async function CommunitySectionPage({ params }: Params) {
  const { country: slug, section } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();
  if (!isValidProviderTab(section)) {
    return <ProviderProfile countrySlug={country.slug} providerSlug={section} />;
  }

  const tab = section;
  const c = { slug: country.slug, currencySymbol: country.currencySymbol, flag: country.flag };

  // --------------------------------------------------------------------------
  // TAB: shops (price sources — the Shop model, auto-synced)
  // --------------------------------------------------------------------------
  if (tab === "shops") {
    const shops = await getShopsOverview(country);
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-lg font-bold tracking-tight sm:text-xl">{country.flag} Community · Providers</h1>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">Shops and supply partners behind local prices, services, and fulfillment.</p>
        </div>
        <CommunityTabs countrySlug={country.slug} active="providers" action={<SubmitProviderButton type="shop" label="Submit" />} />
        <ProviderTabs countrySlug={country.slug} tab={tab} />

        {shops.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {shops.map((s) => (
              <div key={s.id} className="rounded-2xl border p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex size-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                      style={{ backgroundColor: s.color }}
                    >
                      {s.name.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Link href={`/${c.slug}/community/${s.slug}`} className="truncate font-semibold hover:text-primary">
                          {s.name}
                        </Link>
                        <a href={s.website} target="_blank" rel="noopener noreferrer nofollow" aria-label={`${s.name} website`} className="shrink-0 text-muted-foreground hover:text-primary">
                          <ExternalLink className="size-3" />
                        </a>
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">{s.tagline ?? s.website.replace(/^https?:\/\//, "")}</p>
                    </div>
                  </div>
                  <StatusBadge status={s.status} />
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-muted/40 p-2">
                    <div className="text-[10px] font-semibold uppercase text-muted-foreground">Items</div>
                    <div className="text-sm font-bold tabular-nums">{s.listings}</div>
                  </div>
                  <div className="rounded-lg bg-muted/40 p-2">
                    <div className="text-[10px] font-semibold uppercase text-muted-foreground">vs market best</div>
                    <div className="text-sm font-bold tabular-nums">
                      {s.avgVsMarket != null ? `${s.avgVsMarket > 0 ? "+" : ""}${s.avgVsMarket}%` : "—"}
                    </div>
                  </div>
                  <div className="rounded-lg bg-muted/40 p-2">
                    <div className="text-[10px] font-semibold uppercase text-muted-foreground">Last sync</div>
                    <div className="text-sm font-bold">{s.lastSyncAt ? timeAgo(s.lastSyncAt) : "never"}</div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <RefreshCw className={`size-3 ${s.lastSyncStatus === "SUCCESS" ? "text-emerald-500" : s.lastSyncStatus === "FAILED" ? "text-rose-500" : "text-amber-500"}`} />
                    {s.lastSyncStatus ? `Last run: ${s.lastSyncStatus}` : "No runs yet"}
                  </span>
                  <Link href={`/${c.slug}/marketplace/products`} className="font-semibold text-primary hover:underline">
                    Browse prices →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
            <Store className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium">No shops synced for {country.name} yet</p>
            <p className="text-xs text-muted-foreground">Know one? Submit it — the admin reviews every submission.</p>
          </div>
        )}
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // TABS: manufacturers / distributors / wholesale & farms / cold storage /
  // transport (Provider directory)
  // --------------------------------------------------------------------------
  const user = await getCurrentUser();
  const tabDef = PROVIDER_TABS.find((t) => t.value === tab)!;
  const typeFilter = tab === "wholesale" ? ["WHOLESALE", "FARM"] : [tabDef.type];
  const providers = await getProvidersByType(country.id, typeFilter);
  const typeName: Record<string, string> = {
    manufacturers: "manufacturer",
    transport: "transport provider",
    wholesale: "wholesaler / farm",
    "cold-storage": "cold storage",
    distributors: "distributor",
  };
  const typeLabel = typeName[tab] ?? "provider";

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold tracking-tight sm:text-xl">{country.flag} Community · Providers</h1>
        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">Verified organizations and operators across the local supply network.</p>
      </div>
      <CommunityTabs countrySlug={country.slug} active="providers" action={<SubmitProviderButton type={tab} label="Submit" />} />
      <ProviderTabs countrySlug={country.slug} tab={tab} />

      <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
        {tab === "manufacturers" && "Brands and makers behind the products on our shelves — from where the value starts."}
        {tab === "distributors" && "Regional distributors who move goods from makers to shops — minimum lots, coverage and lead times."}
        {tab === "transport" && "Logistics partners moving goods from farms and factories to shops — the cold chain behind the price."}
        {tab === "wholesale" && "Wholesale markets, depots and farms — where shops buy, and where retail prices are born."}
        {tab === "cold-storage" && "Cold stores and warehousing — the quiet half of the supply chain that decides seasonal pricing."}
        {" "}Anyone can add a missing provider — admins review before it goes live. Operators can claim their listing.
      </p>

      {providers.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {providers.map((p) => (
            <div key={p.id} className="flex items-start gap-3 rounded-2xl border p-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-xl" aria-hidden>
                {p.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Link href={`/${country.slug}/community/${p.slug}`} className="truncate font-semibold hover:text-primary">
                    {p.name}
                  </Link>
                  {p.website ? (
                    <a href={p.website} target="_blank" rel="noopener noreferrer nofollow" aria-label={`${p.name} website`} className="shrink-0 text-muted-foreground hover:text-primary">
                      <ExternalLink className="size-3" />
                    </a>
                  ) : null}
                  {p.verified ? <VerifiedBadge /> : null}
                </div>
                {p.description ? <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{p.description}</p> : null}
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  {p.location ? (
                    <span className="flex items-center gap-0.5"><MapPin className="size-2.5" /> {p.location}</span>
                  ) : null}
                  {p.contactEmail ? (
                    <a href={`mailto:${p.contactEmail}`} className="flex items-center gap-0.5 hover:text-primary">
                      <Mail className="size-2.5" /> {p.contactEmail}
                    </a>
                  ) : null}
                  <span className="flex items-center gap-0.5">
                    {p.type === "COLD_STORAGE" ? <Snowflake className="size-2.5" /> : p.type === "DISTRIBUTOR" ? <Building2 className="size-2.5" /> : p.type === "TRANSPORT" ? <Truck className="size-2.5" /> : p.type === "MANUFACTURER" ? <Factory className="size-2.5" /> : <Warehouse className="size-2.5" />}
                    {providerTypeLabel(p.type)}
                  </span>
                  {p.claimStatus || !p.verified ? (
                    <ClaimButton
                      providerId={p.id}
                      providerName={p.name}
                      signedIn={!!user}
                      claimStatus={p.claimStatus}
                      claimedBy={p.claimedBy}
                    />
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
          <span className="text-3xl" aria-hidden>{tabDef.emoji}</span>
          <p className="text-sm font-medium">No {typeLabel}s listed for {country.name} yet</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Know a {typeLabel} that should be here?{" "}
            <Link href={`/submit-source?type=${tab}`} className="font-semibold text-primary hover:underline">
              Submit one
            </Link>{" "}
            — it goes live after admin review.
          </p>
        </div>
      )}

      <div className="rounded-2xl border border-dashed p-4">
        <div className="flex items-center gap-2">
          <Boxes className="size-4 text-primary" />
          <p className="text-sm font-semibold">Why a provider directory?</p>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          Price transparency works best when you can see the whole chain: who makes it (manufacturers), who stocks and
          moves it (cold storage, distributors, transport), who trades it (wholesale &amp; farms) and who sells it to
          you (shops with tracked prices). Listings with a <span className="font-semibold text-sky-700 dark:text-sky-300">verified</span> badge
          were checked by our team; owners can claim their own listing. Submit anyone missing.
        </p>
      </div>
    </div>
  );
}
