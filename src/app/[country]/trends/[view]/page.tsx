import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  Activity, ArrowDownRight, ArrowUpRight, CalendarClock, Flame, Gauge, LineChart, Minus,
  Store, TrendingDown, TrendingUp,
} from "lucide-react";
import { getCountry, getTrends, getPriceChanges } from "@/lib/market";
import { db } from "@/lib/db";
import { getSiteConfig } from "@/lib/config";
import { fmtMoney, fmtDateFull } from "@/lib/format";
import { CategoryTrendChart, IndexChart, ShopTrendChart } from "@/components/site/charts";
import { SectionHeader, DeltaBadge, EmojiTile, Sparkline, StatTile, ShopDot } from "@/components/site/shared";
import { ChangesFilters } from "@/components/site/changes-filters";
import { cn } from "@/lib/utils";
import { AdSlot } from "@/components/site/ad-slot";

// Tab switcher — Overview | Price changes (URL-driven so it's shareable + SEO-safe)
function TrendTabs({ countrySlug, tab, extraQuery }: { countrySlug: string; tab: "overview" | "changes"; extraQuery?: string }) {
  return (
    <div className="flex overflow-hidden rounded-full border bg-card p-0.5" role="tablist" aria-label="Trend views">
      <Link
        href={`/${countrySlug}/trends/overview`}
        role="tab"
        aria-selected={tab === "overview"}
        className={cn(
          "flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium sm:flex-none sm:px-5",
          tab === "overview" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
        )}
      >
        <Activity className="size-3.5" /> Overview
      </Link>
      <Link
        href={`/${countrySlug}/trends/changes${extraQuery ? "?" + extraQuery : ""}`}
        role="tab"
        aria-selected={tab === "changes"}
      >
        <span
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium sm:flex-none sm:px-5",
            tab === "changes" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
          )}
        >
          <LineChart className="size-3.5" /> Price changes
        </span>
      </Link>
    </div>
  );
}

type Params = {
  params: Promise<{ country: string; view: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  return {
    title: `Market trends & price changes — ${country.name}`,
    description: `Market index, category trends, biggest movers, volatility, date-wise price changes and provider price indexes for ${country.name} — computed from daily best prices.`,
  };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function TrendsPage({ params, searchParams }: Params) {
  const { country: slug, view } = await params;
  const sp = await searchParams;
  const country = await getCountry(slug);
  if (!country) notFound();

  if (view !== "overview" && view !== "changes") notFound();
  const tab = view;
  const config = await getSiteConfig();
  const c = { slug: country.slug, currencySymbol: country.currencySymbol, flag: country.flag };

  // --------------------------------------------------------------------------
  // TAB: price changes (formerly its own page — now lives under Trends)
  // --------------------------------------------------------------------------
  if (tab === "changes") {
    const mode = one(sp.mode) === "range" ? ("range" as const) : ("day" as const);
    const date = one(sp.date) ?? "";
    const from = one(sp.from) ?? "";
    const to = one(sp.to) ?? "";
    const dir = (one(sp.dir) ?? "all") as "all" | "up" | "down";
    const category = one(sp.category) ?? "";

    const data = await getPriceChanges(country, {
      date: date || undefined,
      dir,
      category: category || undefined,
      mode,
      from: from || undefined,
      to: to || undefined,
    });
    const cats = await db.category.findMany({
      where: { countryId: country.id, status: "ACTIVE" },
      orderBy: { sortOrder: "asc" },
    });

    const downPct = data.ups + data.downs > 0 ? Math.round((data.downs / (data.ups + data.downs)) * 100) : 0;
    const rangeLabel =
      mode === "range"
        ? `${fmtDateFull(data.from)} → ${fmtDateFull(data.to)}`
        : `${fmtDateFull(data.from)} vs ${fmtDateFull(data.to)}`;

    return (
      <div className="space-y-4">
        <AdSlot placement="trends-mid" variant="banner" />
        <div>
          <h1 className="flex flex-wrap items-center gap-x-2 text-lg font-bold tracking-tight sm:text-xl">
            {country.flag} Price changes
          </h1>
          {/* ONE compact row: tabs left · comparing-the-latest right */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <TrendTabs
              countrySlug={country.slug}
              tab="changes"
              extraQuery={[
                mode === "range" ? "mode=range" : "",
                from ? `from=${from}` : "",
                to ? `to=${to}` : "",
                dir !== "all" ? `dir=${dir}` : "",
                category ? `category=${category}` : "",
              ].filter(Boolean).join("&")}
            />
            <span className="flex min-w-0 items-center gap-1.5 rounded-full bg-muted/60 px-2.5 py-1 text-[11px] font-medium text-muted-foreground" title="What is being compared">
              <LineChart className="size-3 shrink-0 text-primary" />
              <span className="truncate">Comparing the latest · {rangeLabel}</span>
            </span>
          </div>
        </div>

        <ChangesFilters
          countrySlug={country.slug}
          dates={data.availableDates}
          date={data.date}
          from={data.from}
          to={data.to}
          mode={mode}
          dir={dir}
          category={category}
          categories={cats.map((x) => ({ slug: x.slug, name: x.name, emoji: x.emoji }))}
        />

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              <ArrowDownRight className="size-3.5" /> Dropped
            </div>
            <div className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{data.downs}</div>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 dark:border-rose-900 dark:bg-rose-950/30">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300">
              <ArrowUpRight className="size-3.5" /> Rose
            </div>
            <div className="text-xl font-bold tabular-nums text-rose-700 dark:text-rose-300">{data.ups}</div>
          </div>
          <div className="rounded-xl border p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Minus className="size-3.5" /> Unchanged
            </div>
            <div className="text-xl font-bold tabular-nums">{data.flats}</div>
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">
          {data.ups + data.downs > 0
            ? `${downPct}% of changed listings moved down ${mode === "range" ? "over this range" : "today"}.`
            : "No changes recorded between these two snapshots."}
        </p>

        {data.rows.length ? (
          <div className="overflow-hidden rounded-xl border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 font-medium">Shop</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">Previous</th>
                  <th className="px-3 py-2 font-medium">Now</th>
                  <th className="px-3 py-2 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => {
                  const up = r.change > 0;
                  return (
                    <tr key={`${r.productId}-${r.shop.id}-${i}`} className="border-b last:border-0 hover:bg-accent/50">
                      <td className="px-3 py-2.5">
                        <Link href={`/${c.slug}/marketplace/products/${r.productSlug}`} className="flex items-center gap-2 font-medium hover:text-primary">
                          <span className="text-base">{r.emoji}</span>
                          <span className="min-w-0">
                            <span className="block max-w-52 truncate">{r.productName}</span>
                            <span className="block text-[10px] font-normal text-muted-foreground">{r.unit} · {r.categoryName}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <ShopDot color={r.shop.color} /> <span className="hidden max-w-24 truncate sm:inline">{r.shop.name}</span>
                        </span>
                      </td>
                      <td className="hidden px-3 py-2.5 tabular-nums text-muted-foreground sm:table-cell">
                        <s>{fmtMoney(r.from, c)}</s>
                      </td>
                      <td className={`px-3 py-2.5 font-bold tabular-nums ${up ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                        {fmtMoney(r.to, c)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <DeltaBadge pct={r.pct} abs={r.change} currency={c} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-12 text-center">
            <CalendarClock className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium">
              No {dir !== "all" ? dir : ""} changes {mode === "range" ? "over this range" : `on ${fmtDateFull(data.date)}`}
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Try another {mode === "range" ? "date range" : "date"} or direction, or check the overview tab.
            </p>
          </div>
        )}
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // TAB: overview (market trends)
  // --------------------------------------------------------------------------
  const data = await getTrends(country, Number(config["community.consensusWindowDays"] ?? 30));
  const topCategories = data.categoryIndexes.slice(0, 6);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold tracking-tight sm:text-xl">{country.flag} Market trends</h1>
        {/* ONE compact row: tabs left · comparing-the-latest right */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <TrendTabs countrySlug={country.slug} tab="overview" />
          <span className="flex min-w-0 items-center gap-1.5 rounded-full bg-muted/60 px-2.5 py-1 text-[11px] font-medium text-muted-foreground" title="Indexes are computed from daily best prices across every synced shop (first day = 100)">
            <Activity className="size-3 shrink-0 text-primary" />
            <span className="truncate">Comparing the latest · indexes (day 1 = 100)</span>
          </span>
        </div>
      </div>

      {/* stat row */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatTile label="Tracked products" value={data.stats.products} icon={<Activity className="size-3.5" />} />
        <StatTile label="Dropping today" value={data.stats.dropping} icon={<TrendingDown className="size-3.5" />} className="border-emerald-200 dark:border-emerald-900" />
        <StatTile label="Rising today" value={data.stats.rising} icon={<TrendingUp className="size-3.5" />} className="border-rose-200 dark:border-rose-900" />
        <StatTile
          label="Avg daily move"
          value={data.stats.avgDayPct != null ? `${data.stats.avgDayPct > 0 ? "+" : ""}${data.stats.avgDayPct}%` : "—"}
          icon={<Gauge className="size-3.5" />}
        />
      </div>

      {/* market index */}
      <section>
        <SectionHeader
          title="Market index"
          subtitle="Average of normalized daily best prices — the one number for “is the bazar getting pricier?”"
          icon={<LineChart className="size-4.5 text-primary" />}
        />
        <div className="rounded-xl border p-3">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">{country.name} grocery basket index (30d)</span>
            {data.marketIndex.length > 1 ? (
              <DeltaBadge
                pct={((data.marketIndex[data.marketIndex.length - 1].v - data.marketIndex[0].v) / data.marketIndex[0].v) * 100}
                size="md"
              />
            ) : null}
          </div>
          <IndexChart series={data.marketIndex} height={220} />
        </div>
      </section>

      {/* movers */}
      <section className="grid gap-3 lg:grid-cols-2">
        <div className="min-w-0">
          <SectionHeader title="Biggest drops today" icon={<TrendingDown className="size-4.5 text-emerald-600" />} />
          <div className="space-y-1.5">
            {data.moversDown.length ? data.moversDown.map((p) => (
              <Link key={p.id} href={`/${c.slug}/marketplace/products/${p.slug}`} className="flex items-center gap-3 rounded-xl border p-2.5 hover:shadow-md">
                <EmojiTile emoji={p.emoji} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{p.name}</span>
                  <span className="block text-[10px] text-muted-foreground">{p.bestShop?.name ?? "—"} · {p.unit}</span>
                </span>
                <Sparkline data={p.spark.slice(-14)} width={52} height={20} tone="down" />
                <span className="text-right">
                  <span className="block text-[13px] font-bold tabular-nums">{p.bestPrice != null ? fmtMoney(p.bestPrice, c) : "—"}</span>
                  <DeltaBadge pct={p.dayPct} />
                </span>
              </Link>
            )) : <p className="rounded-xl border p-4 text-sm text-muted-foreground">No drops today — stable market.</p>}
          </div>
        </div>
        <div className="min-w-0">
          <SectionHeader title="Biggest rises today" icon={<TrendingUp className="size-4.5 text-rose-600" />} />
          <div className="space-y-1.5">
            {data.moversUp.length ? data.moversUp.map((p) => (
              <Link key={p.id} href={`/${c.slug}/marketplace/products/${p.slug}`} className="flex items-center gap-3 rounded-xl border p-2.5 hover:shadow-md">
                <EmojiTile emoji={p.emoji} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{p.name}</span>
                  <span className="block text-[10px] text-muted-foreground">{p.bestShop?.name ?? "—"} · {p.unit}</span>
                </span>
                <Sparkline data={p.spark.slice(-14)} width={52} height={20} tone="up" />
                <span className="text-right">
                  <span className="block text-[13px] font-bold tabular-nums">{p.bestPrice != null ? fmtMoney(p.bestPrice, c) : "—"}</span>
                  <DeltaBadge pct={p.dayPct} />
                </span>
              </Link>
            )) : <p className="rounded-xl border p-4 text-sm text-muted-foreground">No rises today — enjoy it while it lasts.</p>}
          </div>
        </div>
      </section>

      {/* category trends */}
      <section>
        <SectionHeader
          title="Category trends"
          subtitle="Normalized category indexes — which aisles are moving"
          icon={<span className="text-base">🗂️</span>}
        />
        <div className="grid min-w-0 gap-3 lg:grid-cols-[2fr_1fr]">
          <div className="min-w-0 rounded-xl border p-3">
            <CategoryTrendChart categories={topCategories} height={230} />
          </div>
          <div className="min-w-0 rounded-xl border p-3">
            <p className="mb-2 text-xs font-semibold text-muted-foreground">7-day change by category</p>
            <ul className="space-y-1.5">
              {data.categoryIndexes.map((cat) => (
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

      {/* shop pricing trends */}
      <section>
        <SectionHeader
          title="Shop pricing trends"
          subtitle="Each shop's average price level vs its own day-1 (100 = unchanged) — who is drifting pricier"
          icon={<Store className="size-4.5 text-primary" />}
        />
        <div className="rounded-xl border p-3">
          <ShopTrendChart shops={data.shopIndexes.map((s) => ({ name: s.name, color: s.color, series: s.series }))} height={240} />
          <div className="mt-3 grid grid-cols-2 gap-2 border-t pt-3 sm:grid-cols-4">
            {data.shopIndexes.map((s) => (
              <Link key={s.slug} href={`/${c.slug}/community/shops`} className="rounded-lg bg-muted/40 p-2 hover:bg-accent">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="truncate">{s.name}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>{s.listings} items</span>
                  <DeltaBadge pct={s.change7} />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* volatility */}
      <section>
        <SectionHeader
          title="Most volatile products"
          subtitle="Standard deviation of daily returns — the rollercoaster list"
          icon={<Flame className="size-4.5 text-orange-500" />}
        />
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {data.volatile.map((v) => (
            <Link key={v.slug} href={`/${c.slug}/marketplace/products/${v.slug}`} className="flex items-center justify-between gap-2 rounded-xl border p-2.5 hover:shadow-md">
              <span className="flex items-center gap-2.5">
                <EmojiTile emoji={v.emoji} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold">{v.name}</span>
                  <span className="block text-[10px] text-muted-foreground">{v.unit}</span>
                </span>
              </span>
              <span className="flex items-center gap-1 rounded-lg bg-orange-100 px-2 py-1 text-xs font-bold tabular-nums text-orange-700 dark:bg-orange-950/50 dark:text-orange-300">
                <Flame className="size-3" /> {v.vol.toFixed(1)}%
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
