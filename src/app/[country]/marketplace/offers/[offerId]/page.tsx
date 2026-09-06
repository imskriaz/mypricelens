import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  ArrowDown, ArrowUp, CheckCircle2, ChevronRight, ExternalLink, Gavel, Handshake, MapPin, Store, TrendingUp, Wheat,
} from "lucide-react";
import { getCountry } from "@/lib/market";
import { getCurrentUser } from "@/lib/auth";
import { getOfferDetail } from "@/lib/exchange";
import { fmtMoney, timeAgo } from "@/lib/format";
import { OfferDetailClient } from "@/components/site/offer-detail";
import { CountryFlag } from "@/components/site/country-flag";

type Params = { params: Promise<{ country: string; offerId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug, offerId } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  const offer = await getOfferDetail(country.slug, offerId);
  if (!offer) return {};
  return {
    title: `${offer.product?.name ?? offer.title} — supply offer (${country.name})`,
    description: `${offer.quantity} ${offer.unit} at ${offer.askingPrice} ${country.currencySymbol}/${offer.unit} asking. ${offer.bidCount} bids so far — retail best price side by side.`,
  };
}

export default async function OfferDetailPage({ params }: Params) {
  const { country: slug, offerId } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();

  const user = await getCurrentUser();
  const offer = await getOfferDetail(country.slug, offerId, user?.id);
  if (!offer) notFound();

  const c = { slug: country.slug, currencySymbol: country.currencySymbol, flag: country.flag };
  const matched = offer.status === "MATCHED";
  const wonBid = offer.bids.find((b) => b.status === "WON") ?? null;
  const daysLeft = offer.expiresAt
    ? Math.max(0, Math.ceil((new Date(offer.expiresAt).getTime() - Date.now()) / 86_400_000))
    : null;

  return (
    <div className="w-full min-w-0 space-y-5">
      {/* breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <Link href={`/${c.slug}`} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap hover:text-foreground"><CountryFlag flag={country.flag} code={country.code} slug={country.slug} /> {country.name}</Link>
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"><ChevronRight className="size-3" /><Link href={`/${c.slug}/marketplace/offers`} className="inline-flex items-center gap-1 hover:text-foreground"><CountryFlag flag={country.flag} code={country.code} slug={country.slug} /> Marketplace</Link></span>
        <span className="inline-flex min-w-0 max-w-full items-center gap-1"><ChevronRight className="size-3 shrink-0" /><span className="truncate whitespace-nowrap text-foreground">{offer.product?.name ?? offer.title}</span></span>
      </nav>

      {/* header */}
      <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight">
              <span className="text-2xl" aria-hidden>{offer.product?.emoji ?? "🌾"}</span>
              {offer.product ? (
                <Link href={`/${c.slug}/marketplace/products/${offer.product.slug}`} className="hover:text-primary">
                  {offer.product.name}
                </Link>
              ) : (
                offer.title
              )}
              {matched ? (
                <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <CheckCircle2 className="size-3" /> matched
                </span>
              ) : null}
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {offer.title} · listed by <span className="font-medium text-foreground">{offer.producer.name}</span> · {timeAgo(offer.createdAt)}
              {daysLeft != null ? ` · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left` : ""}
            </p>
            {offer.location ? (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                <MapPin className="size-3" /> {offer.location}
              </p>
            ) : null}
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
              {fmtMoney(offer.askingPrice, c)}
              <span className="text-xs font-medium text-muted-foreground">/{offer.unit}</span>
            </div>
            <div className="text-[11px] text-muted-foreground">{offer.quantity.toLocaleString()} {offer.unit} available</div>
          </div>
        </div>

        {/* retail reference strip */}
        {offer.marketRef ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-muted/40 px-3 py-2 text-xs">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <Store className="size-3.5" /> retail best (published provider): {offer.marketRef.shopName}
            </span>
            <span className="flex items-center gap-2">
              <span className="font-bold tabular-nums">{fmtMoney(offer.marketRef.price, c)}</span>
              {offer.marketRef.price > offer.askingPrice ? (
                <span className="flex items-center gap-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                  <ArrowDown className="size-3" />
                  {(((offer.marketRef.price - offer.askingPrice) / offer.marketRef.price) * 100).toFixed(0)}% below retail
                </span>
              ) : (
                <span className="flex items-center gap-0.5 font-semibold text-rose-500">
                  <ArrowUp className="size-3" /> above retail
                </span>
              )}
            </span>
          </div>
        ) : null}

        {offer.note ? <p className="mt-3 text-sm leading-relaxed text-foreground/90">{offer.note}</p> : null}
      </div>

      {/* matched banner */}
      {matched && wonBid ? (
        <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
          <Handshake className="mt-0.5 size-5 shrink-0 text-emerald-600" />
          <div className="text-sm leading-relaxed">
            <p className="font-bold text-emerald-800 dark:text-emerald-200">This lot is matched</p>
            <p className="text-emerald-700/90 dark:text-emerald-300/90">
              The producer accepted {wonBid.bidderName}&apos;s bid of {fmtMoney(wonBid.price, c)}/{offer.unit} for{" "}
              {wonBid.quantity.toLocaleString()} {offer.unit}. Other bids were marked lost.
            </p>
          </div>
        </div>
      ) : null}

      {/* bids list + actions (client) */}
      <OfferDetailClient
        offer={offer}
        countrySlug={country.slug}
        currencySymbol={country.currencySymbol}
        signedIn={!!user}
        viewerId={user?.id ?? null}
      />

      {/* how bidding works */}
      <div className="grid gap-2 sm:grid-cols-3">
        {[
          { icon: <Gavel className="size-4 text-primary" />, title: "Bid per unit", body: `State your price per ${offer.unit} and how much of the lot you take.` },
          { icon: <TrendingUp className="size-4 text-emerald-600" />, title: "Best bid wins", body: "The producer accepts one bid — both sides get notified and coordinate directly." },
          { icon: <Wheat className="size-4 text-amber-600" />, title: "No middleman", body: "MyPriceLens only makes the match — no fees, no payments, no commissions." },
        ].map((s) => (
          <div key={s.title} className="flex gap-2.5 rounded-xl border p-3">
            <span className="mt-0.5 shrink-0">{s.icon}</span>
            <span>
              <span className="block text-[13px] font-semibold">{s.title}</span>
              <span className="block text-[11px] leading-relaxed text-muted-foreground">{s.body}</span>
            </span>
          </div>
        ))}
      </div>

      <p className="text-center text-[11px] text-muted-foreground">
        <ExternalLink className="mr-1 inline size-3" />
        Offers auto-expire after 14 days · retail reference price is the current best published provider price
        {offer.product ? (
          <>
            {" "}·{" "}
            <Link href={`/${c.slug}/marketplace/products/${offer.product.slug}`} className="font-semibold text-primary hover:underline">
              see the retail price trail
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
}
