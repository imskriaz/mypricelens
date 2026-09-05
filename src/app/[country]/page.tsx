import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  Search, Sparkles, TrendingDown, TrendingUp, Users, ArrowRight, LineChart, RefreshCw, Store, Eye, Wheat,
} from "lucide-react";
import { getCountry, getHomeData, getCategoryTree } from "@/lib/market";
import { getExchangeStats } from "@/lib/exchange";
import { getSiteConfig } from "@/lib/config";
import { makeT } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { fmtMoney, timeAgo } from "@/lib/format";
import { ProductMiniCard } from "@/components/site/product-row";
import { IndexChart } from "@/components/site/charts";
import { SectionHeader, DeltaBadge, fmtPctSafe } from "@/components/site/shared";
import { AdSlot } from "@/components/site/ad-slot";
import { CountryFlag } from "@/components/site/country-flag";
import { SubmitProviderButton } from "@/components/site/submit-provider-button";

type Params = { params: Promise<{ country: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  return {
    title: `${country.name} market prices — best picks, changes & trends`,
    description: `Daily market intelligence for ${country.name}: provider snapshots, community reports, date-wise changes, price history, trends, and marketplace discovery in ${country.currency}.`,
  };
}

export default async function CountryHome({ params }: Params) {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) notFound();

  const config = await getSiteConfig();
  const data = await getHomeData(country, Number(config["community.consensusWindowDays"] ?? 30));
  const exchange = await getExchangeStats(country.slug);
  const tree = await getCategoryTree(country);
  const lang = await getLang();
  const t = makeT(lang);
  const c = { slug: country.slug, currencySymbol: country.currencySymbol, flag: country.flag };

  return (
    <div className="space-y-8">
      {/* hero */}
      <section className="overflow-hidden rounded-2xl border bg-gradient-to-br from-emerald-600 via-emerald-600 to-teal-700 p-5 text-white sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight sm:text-2xl">
              <CountryFlag flag={country.flag} code={country.code} slug={country.slug} className="size-6" /> {country.name} {t("home.decoded")}
            </h1>
            <p className="mt-1.5 text-sm text-emerald-50/90">
              {t("home.heroBody")}
            </p>
          </div>
          <SubmitProviderButton type="shop" label={t("home.submitShop")} className="border-white/20 bg-white/15 text-white backdrop-blur hover:bg-white/25" />
        </div>
        <form action={`/${c.slug}/marketplace/products`} className="mt-4 flex max-w-lg gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/60" />
            <input
              name="q"
              placeholder={t("home.searchPlaceholder", { country: country.name })}
              className="h-11 w-full rounded-full border-0 bg-white/95 pl-9 pr-4 text-sm text-foreground shadow-inner outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-white"
              aria-label="Search products"
            />
          </div>
          <button className="h-11 rounded-full bg-white px-5 text-sm font-bold text-emerald-700 hover:bg-emerald-50">
            {t("home.searchBtn")}
          </button>
        </form>
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            { label: t("home.statProducts"), value: data.stats.products, icon: <Sparkles className="size-3.5" /> },
            { label: t("home.statShops"), value: data.stats.shops, icon: <Store className="size-3.5" /> },
            { label: t("home.statPrices"), value: data.stats.todayUpdates, icon: <RefreshCw className="size-3.5" /> },
            { label: t("home.statReports"), value: data.stats.reports30, icon: <Users className="size-3.5" /> },
          ].map((s) => (
            <div key={s.label} className="rounded-xl bg-white/10 px-3 py-2 backdrop-blur">
              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-emerald-100/90">
                {s.icon} {s.label}
              </div>
              <div className="text-lg font-bold tabular-nums">{s.value}</div>
            </div>
          ))}
        </div>
      </section>

      {/* best picks */}
      <section>
        <SectionHeader
          title={t("home.bestPicks")}
          subtitle="Near their 30-day low or dropping right now — checked across every synced shop"
          icon={<Sparkles className="size-4.5 text-primary" />}
          action={
            <Link href={`/${c.slug}/marketplace/products?sort=drop`} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              See all drops <ArrowRight className="size-3" />
            </Link>
          }
        />
        {data.bestPicks.length ? (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {data.bestPicks.map((p) => {
              const nearLow = p.low30 && p.bestPrice ? p.bestPrice <= p.low30 * 1.01 : false;
              return (
                <ProductMiniCard
                  key={p.id}
                  product={p}
                  country={c}
                  reason={nearLow ? "At 30-day low" : p.dayPct != null && p.dayPct < 0 ? "Dropping today" : undefined}
                />
              );
            })}
          </div>
        ) : (
          <p className="rounded-xl border p-4 text-sm text-muted-foreground">No tracked products yet.</p>
        )}
      </section>

      {/* trending — impression matrix (most viewed) */}
      {data.trending.length ? (
        <section>
          <SectionHeader
            title={t("nav.trendingNow")}
            subtitle="What everyone is checking — product views from the impression matrix"
            icon={<Eye className="size-4.5 text-orange-500" />}
            action={
              <Link href={`/${c.slug}/marketplace/products?sort=popular`} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                Most popular <ArrowRight className="size-3" />
              </Link>
            }
          />
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {data.trending.slice(0, 6).map((p) => (
              <ProductMiniCard key={p.id} product={p} country={c} reason="__popular" />
            ))}
          </div>
        </section>
      ) : null}

      {/* price changes strip */}
      {data.drops.length ? (
        <section>
          <SectionHeader
            title={t("home.movers")}
            subtitle="Date-wise price changes from the latest provider snapshot"
            icon={<TrendingDown className="size-4.5 text-emerald-600" />}
            action={
              <Link href={`/${c.slug}/trends/changes`} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                All changes <ArrowRight className="size-3" />
              </Link>
            }
          />
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-xl border p-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <TrendingDown className="size-3.5" /> Biggest drops
              </p>
              <ul className="space-y-1.5">
                {data.drops.slice(0, 5).map((p) => (
                  <li key={p.id}>
                    <Link href={`/${c.slug}/marketplace/products/${p.slug}`} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-accent">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="text-base">{p.emoji}</span>
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium">{p.name}</span>
                          <span className="block text-[10px] text-muted-foreground">{p.bestShop?.name}</span>
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="text-[13px] font-bold tabular-nums">{p.bestPrice != null ? fmtMoney(p.bestPrice, c) : "—"}</span>
                        <DeltaBadge pct={p.dayPct} currency={c} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border p-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                <TrendingUp className="size-3.5" /> Watch out — rising
              </p>
              <ul className="space-y-1.5">
                {data.categoryHeat.filter((x) => (x.change7 ?? 0) > 0).slice(0, 3).map((cat) => (
                  <li key={cat.slug} className="flex items-center justify-between rounded-lg bg-rose-50/60 px-2 py-1.5 dark:bg-rose-950/30">
                    <span className="text-[13px] font-medium">{cat.emoji} {cat.name} <span className="text-[10px] text-muted-foreground">({cat.count} items)</span></span>
                    <span className="text-[13px] font-bold tabular-nums text-rose-600 dark:text-rose-400">{fmtPctSafe(cat.change7)} 7d</span>
                  </li>
                ))}
                {data.topConsensus.slice(0, 2).map((p) => (
                  <li key={p.id} className="flex items-center justify-between rounded-lg bg-amber-50/60 px-2 py-1.5 dark:bg-amber-950/30">
                    <Link href={`/${c.slug}/marketplace/products/${p.slug}`} className="flex items-center gap-1.5 text-[13px] font-medium hover:underline">
                      <Users className="size-3 text-amber-600" /> {p.name} consensus
                    </Link>
                    <span className="text-[13px] font-bold tabular-nums text-amber-700 dark:text-amber-300">
                      {p.consensus ? fmtMoney(p.consensus.price, c) : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : null}

      {/* market trend */}
      <section>
        <SectionHeader
          title={t("home.marketIndex")}
          subtitle={`Best-price index across ${data.stats.products} products — first day = 100`}
          icon={<LineChart className="size-4.5 text-primary" />}
          action={
            <Link href={`/${c.slug}/trends/overview`} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              Full trends <ArrowRight className="size-3" />
            </Link>
          }
        />
        <div className="grid gap-3 lg:grid-cols-[2fr_1fr]">
          <div className="rounded-xl border p-3">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">Market index (30 days)</span>
              {data.marketChange7 != null ? <DeltaBadge pct={data.marketChange7} size="md" /> : null}
            </div>
            <IndexChart series={data.marketIndex} height={168} />
          </div>
          <div className="rounded-xl border p-3">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">Category heat · 7 days</p>
            <ul className="space-y-1.5">
              {data.categoryHeat.slice(0, 7).map((cat) => (
                <li key={cat.slug}>
                  <Link href={`/${c.slug}/marketplace/products?category=${cat.slug}`} className="flex items-center justify-between rounded-lg px-2 py-1 hover:bg-accent">
                    <span className="text-[13px]">{cat.emoji} {cat.name}</span>
                    <DeltaBadge pct={cat.change7} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* community pulse */}
      {data.communityPulse.length ? (
        <section>
          <SectionHeader
            title={t("home.communityPulse")}
            subtitle="Latest user-reported prices — a separate signal from published provider prices"
            icon={<Users className="size-4.5 text-amber-600" />}
            action={
              <Link href={`/${c.slug}/community/people`} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                Meet the reporters <ArrowRight className="size-3" />
              </Link>
            }
          />
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {data.communityPulse.map((r) => (
              <Link
                key={r.id}
                href={`/${c.slug}/marketplace/products/${r.productSlug}`}
                className="flex items-center gap-2.5 rounded-xl border border-amber-200/70 bg-amber-50/50 p-2.5 hover:shadow-md dark:border-amber-900/60 dark:bg-amber-950/30"
              >
                <span className="text-xl">{r.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{r.productName}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {r.userName} · {timeAgo(r.createdAt)}{r.note ? ` · ${r.note}` : ""}
                  </span>
                </span>
                <span className="text-[13px] font-bold tabular-nums text-amber-700 dark:text-amber-300">{fmtMoney(r.price, c)}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {/* producer exchange teaser */}
      {exchange.open > 0 ? (
        <section>
          <SectionHeader
            title="Market — supply & services"
            subtitle="Farmers list supply and buyers bid; transport, cold storage and wholesale list their services."
            icon={<Wheat className="size-4.5 text-amber-600" />}
            action={
              <Link href={`/${c.slug}/marketplace/offers`} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                Open the Market <ArrowRight className="size-3" />
              </Link>
            }
          />
          <div className="grid grid-cols-3 gap-2.5">
            <Link href={`/${c.slug}/marketplace/offers`} className="rounded-xl border bg-gradient-to-br from-amber-50 to-emerald-50 p-3 hover:shadow-md dark:from-amber-950/40 dark:to-emerald-950/40">
              <div className="text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">{exchange.open}</div>
              <div className="text-[11px] font-medium text-muted-foreground">open supply offers</div>
            </Link>
            <Link href={`/${c.slug}/marketplace/offers`} className="rounded-xl border bg-gradient-to-br from-amber-50 to-emerald-50 p-3 hover:shadow-md dark:from-amber-950/40 dark:to-emerald-950/40">
              <div className="text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">{exchange.bids}</div>
              <div className="text-[11px] font-medium text-muted-foreground">bids placed</div>
            </Link>
            <Link href={`/${c.slug}/marketplace/offers`} className="rounded-xl border bg-gradient-to-br from-amber-50 to-emerald-50 p-3 hover:shadow-md dark:from-amber-950/40 dark:to-emerald-950/40">
              <div className="text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">{exchange.producers}</div>
              <div className="text-[11px] font-medium text-muted-foreground">producers selling</div>
            </Link>
          </div>
        </section>
      ) : null}

      <AdSlot placement="home-mid" variant="banner" />

      {/* categories — directory preview: category tiles with subcategory chips */}
      <section>
        <SectionHeader
          title={t("home.categories")}
          subtitle="Categories → subcategories — the same directory as the mega menu, with what each one is sold in"
          icon={<span className="text-base">🗂️</span>}
          action={
            <Link href={`/${c.slug}/marketplace/products`} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              Full directory <ArrowRight className="size-3" />
            </Link>
          }
        />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {tree.map((cat) => (
            <div
              key={cat.slug}
              className="flex flex-col gap-1.5 rounded-xl border bg-card p-3 transition-shadow hover:shadow-md"
            >
              <Link
                href={`/${c.slug}/marketplace/products?category=${cat.slug}`}
                className="flex flex-col items-center gap-1 text-center"
              >
                <span className="text-2xl">{cat.emoji}</span>
                <span className="text-xs font-semibold">{cat.name}</span>
                <span className="text-[10px] text-muted-foreground">{cat.count} products</span>
              </Link>
              {cat.subs.length ? (
                <div className="flex flex-wrap justify-center gap-x-1.5 gap-y-0.5 border-t pt-1.5 text-center">
                  {cat.subs.slice(0, 4).map((s) => (
                    <Link
                      key={s.slug}
                      href={`/${c.slug}/marketplace/products?category=${cat.slug}&sub=${s.slug}`}
                      className="text-[10px] text-muted-foreground hover:text-primary hover:underline"
                      title={s.units.length ? `Sold in ${s.units.slice(0, 3).join(", ")}` : `${s.count} products`}
                    >
                      {s.name}
                    </Link>
                  ))}
                  {cat.subs.length > 4 ? (
                    <Link href={`/${c.slug}/marketplace/products?category=${cat.slug}`} className="text-[10px] font-medium text-primary hover:underline">
                      +{cat.subs.length - 4}
                    </Link>
                  ) : null}
                </div>
              ) : cat.units.length ? (
                <div className="border-t pt-1.5 text-center text-[10px] text-muted-foreground/80">
                  sold in {cat.units.slice(0, 2).join(" / ")}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
