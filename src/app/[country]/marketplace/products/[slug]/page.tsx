import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import {
  ArrowUpRight, BadgeCheck, ChevronRight, ExternalLink, Eye, History, Info, MapPin, MousePointerClick,
  Route, Store, Users, Zap, Bot, MessageCircle, BadgePercent,
} from "lucide-react";
import { getCountry, getProductDetail, getProductMetadataSummary } from "@/lib/market";
import { getSiteConfig } from "@/lib/config";
import { getCurrentUser } from "@/lib/auth";
import { fmtDateFull, fmtMoney, fmtPct, timeAgo } from "@/lib/format";
import { LazyHistoryChart } from "@/components/site/lazy-charts";
import { ReportPriceForm } from "@/components/site/report-form";
import { CommentSection, FlagButton } from "@/components/site/comment-section";
import { ProductRow } from "@/components/site/product-row";
import { DeltaBadge, ShopDot, SourceBadge, SectionHeader } from "@/components/site/shared";
import { ProductImage } from "@/components/site/product-image";
import { CountryFlag } from "@/components/site/country-flag";
import { ShareButton } from "@/components/site/share-button";
import { TrustBadge } from "@/components/site/shared";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UrlTabs } from "@/components/ui/url-tabs";
import { ViewTracker, TrackedOutboundLink, WatchButton } from "@/components/site/product-actions";
import { AddToCartButton } from "@/components/site/cart";
import { SubmitProviderButton } from "@/components/site/submit-provider-button";
import { listActivityActors, loadActivitySocial, publicActivityActor, visibleActivityActorWhere } from "@/lib/activity-social";

type Params = { params: Promise<{ country: string; slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug, slug: productSlug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  const d = await getProductMetadataSummary(country.id, productSlug);
  if (!d) return {};
  const best = d.bestPrice;
  return {
    title: `${d.name} price — ${country.name}`,
    description:
      `${d.name}${d.unit ? ` (${d.unit})` : ""} price in ${country.name}: ${best != null ? `best ${fmtMoney(best, country)} at ${d.bestShopName}` : "community reports available"}. ` +
      `${d.providerCount} current shop price${d.providerCount === 1 ? "" : "s"}, ${d.reportCount} community price reports, 30-day history and trend.`,
    alternates: { canonical: `/${country.slug}/marketplace/products/${d.slug}` },
    openGraph: {
      title: `${d.name} — price & history (${country.flag} ${country.name})`,
      description: d.description ?? undefined,
    },
  };
}

export default async function ProductPage({ params }: Params) {
  const { country: slug, slug: productSlug } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();
  const config = await getSiteConfig();
  const consensusWindow = Number(config["community.consensusWindowDays"] ?? 30);
  const user = await getCurrentUser();
  const detail = await getProductDetail(country, productSlug, consensusWindow, user?.id);
  if (!detail) notFound();

  const p = detail.product;
  const c = { slug: country.slug, currencySymbol: country.currencySymbol, flag: country.flag };
  // Out-of-stock observations remain visible as availability evidence but are
  // never eligible for the displayed best price or cross-country conversion.
  const best = detail.providers.find((provider) => provider.inStock) ?? null;

  // community comments (visible only)
  const [comments, activityActors] = await Promise.all([db.comment.findMany({
    where: { productId: p.id, status: "VISIBLE", ...visibleActivityActorWhere },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      user: { select: { id: true, name: true, handle: true, avatarEmoji: true } },
      actorShop: { select: { id: true, name: true, slug: true, country: { select: { slug: true } } } },
      actorProvider: { select: { id: true, name: true, slug: true, emoji: true, country: { select: { slug: true } } } },
    },
  }), user ? listActivityActors(user.id, country.id, country.slug) : Promise.resolve([])]);
  const commentSocial = await loadActivitySocial(comments.map((comment) => ({ targetType: "COMMENT", targetId: comment.id })), user?.id);

  // JSON-LD for SEO
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.description ?? `${p.name} price tracking in ${country.name}`,
    category: p.categoryName,
    brand: p.brand ? { "@type": "Brand", name: p.brand } : undefined,
    offers: best
      ? {
          "@type": "Offer",
          price: best.price,
          priceCurrency: country.currency,
          availability: best.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          url: best.url ?? country.slug,
          seller: { "@type": "Organization", name: best.shop.name },
        }
      : undefined,
  };

  const chartProviders = detail.providers.map((pr) => ({
    id: pr.shop.id,
    name: pr.shop.name,
    color: pr.shop.color,
    series: pr.series,
  }));

  const shopOptions = detail.providers.map((pr) => ({ id: pr.shop.id, name: pr.shop.name }));
  const nextRunInfo = detail.providers.length
    ? `Updated ${fmtDateFull(best?.day ?? "")}`
    : "No provider listing yet";

  const commentsCount = comments.length;

  return (
    <div className="space-y-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ViewTracker productId={p.id} />

      {/* breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <Link href={`/${c.slug}`} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap hover:text-foreground"><CountryFlag flag={country.flag} code={country.code} slug={country.slug} /> {country.name}</Link>
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"><ChevronRight className="size-3" /><Link href={`/${c.slug}/marketplace/products`} className="hover:text-foreground">Products</Link></span>
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"><ChevronRight className="size-3" /><Link href={`/${c.slug}/marketplace/products?category=${p.categorySlug}`} className="hover:text-foreground">{p.categoryName}</Link></span>
        {p.subSlug ? (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"><ChevronRight className="size-3" /><Link href={`/${c.slug}/marketplace/products?category=${p.categorySlug}&sub=${p.subSlug}`} className="hover:text-foreground">{p.subName}</Link></span>
        ) : null}
        {detail.classification?.generic ? (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"><ChevronRight className="size-3" /><Link href={`/${c.slug}/marketplace/products/generic/${detail.classification.generic.slug}`} className="hover:text-foreground">{detail.classification.generic.name}</Link></span>
        ) : null}
        <span className="inline-flex min-w-0 max-w-full items-center gap-1"><ChevronRight className="size-3 shrink-0" /><span className="truncate whitespace-nowrap text-foreground">{p.name}</span></span>
      </nav>

      {/* header */}
      <div className="flex flex-wrap items-start gap-4">
        <ProductImage src={p.imageUrl} alt={p.name} emoji={p.emoji} size="lg" className="rounded-2xl" />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{p.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:text-sm">
            {p.brand ? <span className="font-medium text-foreground/80">{p.brand}</span> : null}
            {p.unit ? <span>{p.unit}</span> : null}
            {p.unitPriceLabel ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                <BadgePercent className="size-3" /> {p.unitPriceLabel}
              </span>
            ) : null}
            <span>
              {p.categoryEmoji} {p.categoryName}
              {p.subName ? <span className="text-muted-foreground/70"> › {p.subName}</span> : null}
            </span>
            {p.origin === "COMMUNITY" ? (
              <span className="flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                <Users className="size-3" /> Community-listed{p.listedByName ? ` by ${p.listedByName}` : ""}
              </span>
            ) : null}
            {p.firstTracked ? <span>listed since {fmtDateFull(p.firstTracked)}</span> : null}
            {detail.watchers > 0 ? (
              <span className="flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
                <Eye className="size-3" /> {detail.watchers} watching
              </span>
            ) : null}
            <FlagButton targetType="PRODUCT" targetId={p.id} label="Report issue" />
          </div>
          {p.note ? (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <Info className="size-3.5 shrink-0" /> {p.note}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WatchButton
            productId={p.id}
            productName={p.name}
            initial={detail.isWatched}
            initialTarget={detail.viewerTarget}
            signedIn={!!user}
            watchers={detail.watchers}
            withLabel
            currencySymbol={country.currencySymbol}
          />
          <AddToCartButton
            country={c.slug}
            item={{ slug: p.slug, name: p.name, emoji: p.emoji, unit: p.unit }}
            withLabel
          />
          <ShareButton
            title={p.name}
                          text={`${p.name} — best price ${best ? fmtMoney(best.price, c) : "—"} at ${best?.shop.name ?? "—"} · MyPriceLens`}
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        {/* left column */}
        <div className="min-w-0 space-y-6">
                {/* best price + other options */}
          <section className="rounded-2xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
                <Zap className="size-4 text-primary" /> Best price now
                <SourceBadge kind="PROVIDER" />
              </h2>
              <span className="text-[11px] text-muted-foreground">{nextRunInfo}</span>
            </div>

            {best ? (
              <>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-bold tabular-nums sm:text-4xl">{fmtMoney(best.price, c)}</span>
                      <DeltaBadge pct={detail.dayPct} size="md" currency={c} />
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                      <ShopDot color={best.shop.color} />
                      <span className="font-medium text-foreground">{best.shop.name}</span>
                      {!best.inStock ? <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">out of stock</span> : null}
                    </div>
                    {detail.low30 != null ? (
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        30-day range {fmtMoney(detail.low30, c)} – {fmtMoney(detail.high30, c)}
                        {detail.weekPct != null ? ` · 7d ${fmtPct(detail.weekPct)}` : ""}
                        {best.price <= detail.low30 * 1.005 ? (
                          <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">30-day low</span>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                  {best.url ? (
                    <TrackedOutboundLink
                      href={best.url}
                      productId={p.id}
                      className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                      ariaLabel={`Buy ${p.name} at ${best.shop.name}`}
                    >
                      Buy at {best.shop.name} <ExternalLink className="size-3.5" />
                    </TrackedOutboundLink>
                  ) : null}
                </div>

                {/* other options — deliberately NOT a head-to-head grid */}
                {detail.providers.length > 1 ? (
                  <div className="mt-4 border-t pt-3">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Other shops ({detail.providers.length - 1} more)
                    </p>
                    <ul className="grid gap-1.5 sm:grid-cols-2">
                      {detail.providers.slice(1).map((pr) => (
                        <li key={pr.shop.id}>
                          <TrackedOutboundLink
                            href={pr.url ?? pr.shop.website}
                            productId={p.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-sm hover:bg-accent"
                            ariaLabel={`${p.name} at ${pr.shop.name}`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <ShopDot color={pr.shop.color} />
                              <span className="truncate font-medium">{pr.shop.name}</span>
                              {!pr.inStock ? <span className="text-[9px] font-bold uppercase text-rose-500">out of stock</span> : null}
                            </span>
                            <span className="flex items-center gap-1.5">
                              <span className="font-bold tabular-nums">{fmtMoney(pr.price, c)}</span>
                              {pr.prevPrice != null && pr.prevPrice !== pr.price ? (
                                <DeltaBadge pct={((pr.price - pr.prevPrice) / pr.prevPrice) * 100} />
                              ) : null}
                              <ArrowUpRight className="size-3 text-muted-foreground" />
                            </span>
                          </TrackedOutboundLink>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                <span>No shop prices are available yet. See community price reports below.</span>
                <SubmitProviderButton type="shop" label="Submit a shop" />
              </div>
            )}
          </section>

          {detail.countryComparisons.length > 1 ? (
            <section className="rounded-2xl border p-4" aria-label="Cross-country product comparison">
              <SectionHeader title="Across countries" subtitle="Same canonical product · native currencies · no hidden conversion" icon={<Route className="size-4.5 text-primary" />} />
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {detail.countryComparisons.map((item) => (
                  <Link key={item.countrySlug} href={`/${item.countrySlug}/marketplace/products/${item.productSlug}`} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border bg-muted/20 px-3 py-2.5 hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold">{item.countryFlag} {item.countryName}</span><span className="block truncate text-[11px] text-muted-foreground">{item.bestShopName ?? "No approved shop price"} · {item.providerCount} shop{item.providerCount === 1 ? "" : "s"}{item.observedAt ? ` · ${fmtDateFull(item.observedAt)}` : ""}</span></span>
                    <span className="shrink-0 text-right"><span className="block font-bold tabular-nums">{item.bestPrice != null ? new Intl.NumberFormat("en", { style: "currency", currency: item.currency, maximumFractionDigits: 2 }).format(item.bestPrice) : "—"}</span><span className="text-[10px] text-muted-foreground">{item.currency}</span></span>
                  </Link>
                ))}
              </div>
              {detail.countryComparisons.some((item) => item.conversion) ? (
                <div className="mt-4 overflow-x-auto rounded-xl border">
                  <table className="w-full min-w-[34rem] text-left text-xs">
                    <caption className="sr-only">Cross-country prices converted to {country.currency}</caption>
                    <thead className="bg-muted/40 text-[10px] uppercase tracking-wide text-muted-foreground">
                      <tr><th scope="col" className="px-3 py-2">Country</th><th scope="col" className="px-3 py-2">Native price</th><th scope="col" className="px-3 py-2">Approx. in {country.currency}</th><th scope="col" className="px-3 py-2">Observed</th></tr>
                    </thead>
                    <tbody>
                      {detail.countryComparisons.map((item) => (
                        <tr key={`conversion-${item.countrySlug}`} className="border-t">
                          <th scope="row" className="px-3 py-2 font-semibold">{item.countryFlag} {item.countryName}</th>
                          <td className="px-3 py-2 tabular-nums">{item.bestPrice != null ? new Intl.NumberFormat("en", { style: "currency", currency: item.currency, maximumFractionDigits: 2 }).format(item.bestPrice) : "—"}</td>
                          <td className="px-3 py-2 tabular-nums">{item.conversion ? `${item.conversion.targetSymbol}${item.conversion.value.toFixed(2)}` : "—"}</td>
                          <td className="px-3 py-2 text-muted-foreground">{item.conversion ? <>{fmtDateFull(item.conversion.observedAt)} · <a href={item.conversion.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-dotted underline-offset-2">{item.conversion.source}</a></> : "Rate unavailable or stale"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-3 text-[11px] text-muted-foreground">Conversion table unavailable until a worker stores a fresh daily FX snapshot. Native prices remain authoritative.</p>
              )}
            </section>
          ) : null}

          {/* price history */}
          <section className="rounded-2xl border p-4">
            <SectionHeader
              title="Price history"
              subtitle="Shop prices and community reports, shown separately"
              icon={<History className="size-4.5 text-primary" />}
            />
            {chartProviders.length || detail.communitySeries.length ? (
              <LazyHistoryChart
                providers={chartProviders}
                bestSeries={detail.bestSeries}
                communitySeries={detail.communitySeries}
                currencySymbol={country.currencySymbol}
              />
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">No history yet.</p>
            )}
          </section>

          {/* Exact product detail plus additive category/generic/facet metadata. */}
          {p.description || detail.classification ? (
            <section className="rounded-2xl border p-4">
              <h2 className="mb-2 text-sm font-bold uppercase tracking-wide">About this product</h2>
              {p.description ? <p className="text-sm leading-relaxed text-foreground/90">{p.description}</p> : null}
              {/* meta chips — brand, unit, canonical units, keywords, category price range */}
              <div className="mt-3 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {detail.classification?.generic ? (
                    <Link href={`/${c.slug}/marketplace/products/generic/${detail.classification.generic.slug}`} className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary hover:bg-primary/20">
                      Generic: {detail.classification.generic.name}
                      {detail.classification.generic.path !== detail.classification.generic.name ? ` · ${detail.classification.generic.path}` : ""}
                    </Link>
                  ) : null}
                  {p.brand ? (
                    <span className="rounded-full bg-muted px-2 py-0.5 font-semibold">🏷️ {p.brand}</span>
                  ) : null}
                  <span className="rounded-full bg-muted px-2 py-0.5 font-semibold">⚖️ sold as {p.unit}</span>
                  {detail.classification?.features
                    .filter((feature) => !["brand", "weight", "pack-size"].includes(feature.key))
                    .map((feature) => (
                      <span key={`${feature.key}-${feature.value}`} className="rounded-full bg-muted px-2 py-0.5 font-semibold">
                        {feature.key.replaceAll("-", " ")}: {feature.value}
                      </span>
                    ))}
                  {detail.meta?.units?.length ? (
                    <span className="rounded-full bg-muted/60 px-2 py-0.5 text-muted-foreground">
                      usually sold in {detail.meta.units.slice(0, 4).join(" · ")}
                    </span>
                  ) : null}
                  {detail.meta?.brands?.length && !p.brand ? (
                    <span className="rounded-full bg-muted/60 px-2 py-0.5 text-muted-foreground">
                      brands: {detail.meta.brands.slice(0, 4).join(", ")}
                    </span>
                  ) : null}
                </div>
                {detail.meta?.priceMin != null && detail.meta?.priceMax != null ? (
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    📏 Typical price range for {p.subName ?? p.categoryName}: {fmtMoney(detail.meta.priceMin, c)} – {fmtMoney(detail.meta.priceMax, c)} —
                    anything far outside is worth reporting.
                  </p>
                ) : null}
                {detail.low30 != null && detail.high30 != null ? (
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    📊 30-day band: {fmtMoney(detail.low30, c)} – {fmtMoney(detail.high30, c)} ·
                    first listed {p.firstTracked ? timeAgo(p.firstTracked) : "recently"}.
                  </p>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* community + transparency tabs: prices · discussion · price trail */}
          <section className="rounded-2xl border p-4">
            <UrlTabs defaultValue="prices" values={["prices", "discussion", "trail"]} param="view">
              {/* ONE compact row: tabs left, context right */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList className="grid h-10 w-full max-w-md grid-cols-3 rounded-full p-1 sm:w-auto">
                  <TabsTrigger value="prices" className="rounded-full px-2 text-xs font-semibold data-[state=active]:shadow-sm">
                    <Users className="mr-1 size-3.5" /> Community prices
                  </TabsTrigger>
                  <TabsTrigger value="discussion" className="rounded-full px-2 text-xs font-semibold data-[state=active]:shadow-sm">
                    <MessageCircle className="mr-1 size-3.5" /> Discussion
                    <span className="ml-1 rounded-full bg-muted px-1.5 text-[10px] font-bold text-muted-foreground">{commentsCount}</span>
                  </TabsTrigger>
                  <TabsTrigger value="trail" className="rounded-full px-2 text-xs font-semibold data-[state=active]:shadow-sm">
                    <Route className="mr-1 size-3.5" /> Price trail
                    <span className="ml-1 hidden rounded-full bg-muted px-1.5 text-[10px] font-bold text-muted-foreground sm:inline">{detail.trace.length}</span>
                  </TabsTrigger>
                </TabsList>
                <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <SourceBadge kind="COMMUNITY" />
                  {detail.reportCount} reports · {detail.trace.length} price updates
                </span>
              </div>

              {/* TAB: community prices */}
              <TabsContent value="prices" className="mt-4 space-y-3">
                {detail.consensus ? (
                  <div className="rounded-xl bg-amber-50/70 p-3.5 dark:bg-amber-950/30">
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
                        {fmtMoney(detail.consensus.price, c)}
                      </span>
                      <span className="text-xs font-medium text-amber-700/80 dark:text-amber-300/80">most reported community price</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                      Most frequent value reported by users — {detail.consensus.count} of {detail.reportCount} reports
                      at this price, from {detail.consensus.reporters} different reporters. Last report {timeAgo(detail.consensus.lastAt)}.
                      Community reports are shown separately from shop prices.
                    </p>
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed p-3.5 text-sm text-muted-foreground">
                    No community reports in the last {consensusWindow} days. If you&apos;ve seen this item locally, report
                    the price below — we highlight the price reported most often.
                  </p>
                )}

                {detail.reports.length ? (
                  <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                    {detail.reports.map((r) => (
                      <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-2 text-sm">
                        <span className="min-w-0">
                          <span className="font-medium">{r.userName}</span>
                          <TrustBadge level={r.reporterLevel} className="ml-1" />
                          <span className="text-muted-foreground">
                            {" · "}
                            {r.channel === "online" ? r.shopName ?? "online" : r.storeName || r.shopName || "local market"}
                            {r.location ? (
                              <span className="ml-1 inline-flex items-center gap-0.5">
                                <MapPin className="size-2.5" aria-hidden /> {r.location}
                              </span>
                            ) : null}
                            {" · "}{timeAgo(r.createdAt)}
                          </span>
                          {r.note ? <span className="block truncate text-[11px] text-muted-foreground">“{r.note}”</span> : null}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <FlagButton targetType="PRICE_REPORT" targetId={r.id} />
                          <span className="font-bold tabular-nums text-amber-700 dark:text-amber-300">{fmtMoney(r.price, c)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {Boolean(config["community.reportsEnabled"]) ? (
                  <ReportPriceForm
                    productId={p.id}
                    productSlug={p.slug}
                    countrySlug={country.slug}
                    currencySymbol={country.currencySymbol}
                    shops={shopOptions}
                    signedIn={!!user}
                    lastConsensus={detail.consensus?.price ?? null}
                  />
                ) : (
                  <p className="text-xs text-muted-foreground">Community price reporting is currently unavailable.</p>
                )}
              </TabsContent>

              {/* TAB: discussion */}
              <TabsContent value="discussion" className="mt-2">
                {Boolean(config["community.commentsEnabled"]) ? (
                  <CommentSection
                    productId={p.id}
                    initialComments={comments.map((cm) => ({
                      id: cm.id,
                      actor: publicActivityActor(cm, country.slug),
                      body: cm.body,
                      createdAt: cm.createdAt.toISOString(),
                      summary: commentSocial.get(`COMMENT:${cm.id}`)!,
                    }))}
                    signedIn={!!user}
                    countrySlug={country.slug}
                    actors={activityActors}
                    embedded
                  />
                ) : (
                  <p className="py-4 text-sm text-muted-foreground">Discussion is currently unavailable.</p>
                )}
              </TabsContent>

              {/* TAB: price trail — transparency: how the price got here */}
              <TabsContent value="trail" className="mt-2">
                <p className="mb-3 flex items-center gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
                  <Route className="size-3 text-primary" />
                  Explore shop prices and community reports, with links to their sources.
                </p>
                {detail.trace.length ? (
                  <ol className="relative max-h-96 space-y-0 overflow-y-auto pr-1">
                    {detail.trace.slice(0, 18).map((ev) => (
                      <li key={ev.id} className="relative flex gap-3 pb-3 pl-1 last:pb-0">
                        {/* timeline rail */}
                        <span className="absolute left-[13px] top-6 h-[calc(100%-8px)] w-px bg-border last:hidden" aria-hidden />
                        <span className={`z-10 mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${
                          ev.kind === "SYNC"
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                        }`}>
                          {ev.kind === "SYNC" ? <Bot className="size-3.5" /> : <Users className="size-3.5" />}
                        </span>
                        <div className="min-w-0 flex-1 rounded-xl bg-muted/40 px-2.5 py-2">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                            <span className="text-[13px] font-semibold">
                              {ev.kind === "SYNC" ? (
                                <>
                                  <span className="text-muted-foreground">{ev.shopName}</span>{" "}
                                  {ev.from != null ? (
                                    <>
                                      <s className="text-muted-foreground/70">{fmtMoney(ev.from, c)}</s>
                                      <span className="mx-1 text-muted-foreground">→</span>
                                      <span className={ev.to > ev.from ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}>
                                        {fmtMoney(ev.to, c)}
                                      </span>
                                    </>
                                  ) : (
                                    <span>{fmtMoney(ev.to, c)} first recorded price</span>
                                  )}
                                </>
                              ) : (
                                <>
                                  {ev.userName} paid <span className="text-amber-700 dark:text-amber-300">{fmtMoney(ev.to, c)}</span>
                                </>
                              )}
                            </span>
                            <span className="shrink-0 text-[11px] text-muted-foreground">{fmtDateFull(ev.day)}</span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                            {ev.kind === "SYNC" ? (
                              <>
                                <span className="flex items-center gap-1"><SourceBadge kind="PROVIDER" /> shop price</span>
                                {ev.url ? (
                                  <a href={ev.url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-0.5 font-medium text-primary hover:underline">
                                    <ExternalLink className="size-2.5" /> source listing
                                  </a>
                                ) : null}
                              </>
                            ) : (
                              <>
                                <span className="flex items-center gap-1"><SourceBadge kind="COMMUNITY" /> user report</span>
                                {ev.location ? (
                                  <span className="flex items-center gap-0.5">
                                    <MapPin className="size-2.5" /> {ev.location}
                                  </span>
                                ) : null}
                                {ev.channel === "online" ? <span>online</span> : null}
                              </>
                            )}
                            <span className="ml-auto">{timeAgo(ev.createdAt)}</span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="py-4 text-center text-sm text-muted-foreground">No price updates yet.</p>
                )}
                {detail.trace.length > 18 ? (
                  <p className="mt-1 border-t pt-2 text-[11px] text-muted-foreground">
                    Showing the latest 18 of {detail.trace.length} price updates.
                  </p>
                ) : null}
              </TabsContent>
            </UrlTabs>
          </section>
        </div>

        {/* right column — sticky on desktop so key info follows the reader */}
        <aside className="min-w-0 space-y-4 self-start lg:sticky lg:top-20">
          {/* ad placement */}


          {/* impressions */}
          {detail.metrics ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl border p-3 text-center">
                <Eye className="mx-auto size-4 text-primary" />
                <div className="mt-1 text-lg font-bold tabular-nums leading-none">
                  {detail.metrics.views >= 1000 ? `${(detail.metrics.views / 1000).toFixed(1)}k` : detail.metrics.views}
                </div>
                <div className="mt-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">views</div>
              </div>
              <div className="rounded-2xl border p-3 text-center">
                <MousePointerClick className="mx-auto size-4 text-primary" />
                <div className="mt-1 text-lg font-bold tabular-nums leading-none">
                  {detail.metrics.linkOpens >= 1000 ? `${(detail.metrics.linkOpens / 1000).toFixed(1)}k` : detail.metrics.linkOpens}
                </div>
                <div className="mt-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">shop links opened</div>
              </div>
            </div>
          ) : null}

          <div className="rounded-2xl border p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
              <Store className="size-4 text-primary" /> Where to buy
            </h2>
            <ul className="space-y-2">
              {detail.providers.map((pr) => (
                <li key={pr.shop.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <ShopDot color={pr.shop.color} />
                    <span className="truncate">{pr.shop.name}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="font-semibold tabular-nums">{fmtMoney(pr.price, c)}</span>
                    <span className={`rounded px-1 py-0.5 text-[9px] font-bold uppercase ${pr.inStock ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" : "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"}`}>
                      {pr.inStock ? "in" : "out"}
                    </span>
                  </span>
                </li>
              ))}
              {detail.providers.length === 0 ? (
                <li className="text-sm text-muted-foreground">No provider listings yet.</li>
              ) : null}
            </ul>
            <div className="mt-3 border-t pt-3 text-[11px] leading-relaxed text-muted-foreground">
              <BadgeCheck className="mr-1 inline size-3 text-primary" />
              Shop prices and availability reflect our latest checks. Most commonly reported community price
              {detail.consensus ? `: ${fmtMoney(detail.consensus.price, c)} (${detail.consensus.count} reports)` : ": no reports yet"}.
            </div>
          </div>

          {detail.related.length ? (
            <div className="rounded-2xl border p-4">
              <h2 className="mb-3 text-sm font-bold uppercase tracking-wide">Similar in {p.subName ?? p.categoryName}</h2>
              <div className="space-y-1.5">
                {detail.related.map((r) => (
                  <ProductRow key={r.id} product={r} country={c} compact />
                ))}
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
