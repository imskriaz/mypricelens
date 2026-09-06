import Link from "next/link";
import { notFound } from "next/navigation";
import {
  BadgeCheck, Boxes, ChevronRight, ExternalLink, Globe, MapPin, ShieldCheck, Truck, Wrench, Package,
} from "lucide-react";
import { getCountry } from "@/lib/market";
import { getCurrentUser } from "@/lib/auth";
import { getProviderPage, listServicesFor } from "@/lib/services";
import { providerTypeLabel } from "@/lib/providers";
import { ClaimButton } from "@/components/site/claim-button";
import { ProviderServices } from "@/components/site/provider-services";
import { AdSlot } from "@/components/site/ad-slot";
import { timeAgo } from "@/lib/format";
import { CountryFlag } from "./country-flag";

export async function ProviderProfile({ countrySlug, providerSlug }: { countrySlug: string; providerSlug: string }) {
  const country = await getCountry(countrySlug);
  if (!country) notFound();

  const [page, user] = await Promise.all([getProviderPage(country.id, providerSlug), getCurrentUser()]);
  if (!page) notFound();

  const services = await listServicesFor({ kind: page.kind, id: page.id });

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <Link href={`/${country.slug}`} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap hover:text-foreground"><CountryFlag flag={country.flag} slug={country.slug} /> {country.name}</Link>
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"><ChevronRight className="size-3" /><Link href={`/${country.slug}/community/shops`} className="hover:text-foreground">Community</Link></span>
        <span className="inline-flex min-w-0 max-w-full items-center gap-1"><ChevronRight className="size-3 shrink-0" /><span className="truncate whitespace-nowrap text-foreground">{page.name}</span></span>
      </nav>

      {/* provider header */}
      <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className="flex size-12 shrink-0 items-center justify-center rounded-xl text-2xl"
              style={page.color ? { backgroundColor: `${page.color}22`, color: page.color } : { backgroundColor: "hsl(var(--muted))" }}
              aria-hidden
            >
              {page.emoji}
            </span>
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight">
                {page.name}
                {page.verified ? (
                  <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase text-primary" title="Verified by the MyPriceLens team">
                    <BadgeCheck className="size-3" /> verified
                  </span>
                ) : null}
                {page.claimStatus === "PENDING" ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    claim pending
                  </span>
                ) : null}
              </h1>
              <p className="mt-0.5 text-xs capitalize text-muted-foreground">
                {page.kind === "SHOP" ? "Shop — tracked price source" : providerTypeLabel(page.type)}
                {page.claimedBy ? ` · managed by ${page.claimedBy}` : ""}
              </p>
              {page.location ? (
                <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                  <MapPin className="size-3" /> {page.location}
                </p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            {page.website ? (
              <a
                href={page.website}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="flex items-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent"
              >
                <Globe className="size-3" /> Website <ExternalLink className="size-3" />
              </a>
            ) : null}
            {page.contactEmail ? (
              <a
                href={`mailto:${page.contactEmail}`}
                className="flex items-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent"
              >
                ✉️ {page.contactEmail}
              </a>
            ) : null}
            {page.kind === "PROVIDER" ? <ClaimButton providerId={page.id} providerName={page.name} signedIn={!!user} claimStatus={page.claimStatus} claimedBy={page.claimedBy} /> : null}
          </div>
        </div>

        {page.description ? (
          <p className="mt-3 text-sm leading-relaxed text-foreground/90">{page.description}</p>
        ) : null}

        {/* quick stats strip */}
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2.5 py-1 text-[11px] font-medium">
            <Boxes className="size-3 text-primary" />
            {page.kind === "SHOP" ? `${page.listings ?? 0} tracked products` : `${page.listings ?? 0} linked entries`}
          </span>
          <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2.5 py-1 text-[11px] font-medium">
            <Wrench className="size-3 text-primary" /> {services.length} service{services.length === 1 ? "" : "s"} listed
          </span>
          {page.kind === "SHOP" && page.deliveryMode ? (
            <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2.5 py-1 text-[11px] font-medium">
              <Truck className="size-3 text-primary" />
              {page.deliveryMode === "FREE"
                ? "Free delivery"
                : page.deliveryMode === "PER_KG"
                  ? `Delivery ৳${page.deliveryAmount}/kg`
                  : page.deliveryMode === "PERCENT"
                    ? `Delivery ${page.deliveryAmount}% of order`
                    : `Delivery ৳${page.deliveryAmount} flat`}
            </span>
          ) : null}
          {page.lastSyncAt ? (
            <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2.5 py-1 text-[11px] font-medium">
              <ShieldCheck className="size-3 text-emerald-600" /> synced {timeAgo(page.lastSyncAt)}
              {page.lastSyncStatus ? ` · ${page.lastSyncStatus.toLowerCase()}` : ""}
            </span>
          ) : null}
        </div>
        {page.deliveryNote ? (
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">🚚 {page.deliveryNote}</p>
        ) : null}
      </div>

      {/* services — request directly from the provider's page */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
            <Wrench className="size-4 text-primary" /> Services
          </h2>
          <Link href={`/${country.slug}/marketplace/services`} className="text-[11px] font-semibold text-primary hover:underline">
            See all services
          </Link>
        </div>
        <ProviderServices services={services} countrySlug={country.slug} />
      </section>

      {/* also-in-market strip */}
      <section className="rounded-2xl border bg-gradient-to-br from-amber-50 to-emerald-50 p-4 dark:from-amber-950/30 dark:to-emerald-950/30">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <Package className="size-4 text-amber-600" /> Also in the Market
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          Supply offers from producers and services from every provider — one marketplace beside the retail
          prices we track.
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <Link
            href={`/${country.slug}/marketplace/offers`}
            className="flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
          >
            <Package className="size-3" /> Supply offers
          </Link>
          <Link
            href={`/${country.slug}/marketplace/services`}
            className="flex items-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent"
          >
            <Wrench className="size-3" /> All services
          </Link>
          <Link
            href={`/${country.slug}/marketplace/products`}
            className="flex items-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent"
          >
            Product prices
          </Link>
        </div>
      </section>

      <AdSlot placement="product-aside" variant="banner" />
    </div>
  );
}
