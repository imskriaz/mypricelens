import Link from "next/link";
import {
  ArrowDown, ArrowUp, BadgeCheck, ChevronRight, Eye, LayoutDashboard, Minus, PackageCheck,
  Store, TrendingDown, TrendingUp, Wallet,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getOwnerDashboard } from "@/lib/dash";
import { db } from "@/lib/db";
import { fmtMoney } from "@/lib/format";
import { DeltaBadge, EmojiTile, ShopDot, SectionHeader, fmtPctSafe } from "@/components/site/shared";
import { DashClaimButton } from "@/components/site/dash-claim-button";
import { ApiKeyManager } from "@/components/site/api-key-manager";
import { ServicesManager } from "@/components/site/services-manager";
import { getCountry } from "@/lib/market";
import { CountryFlag } from "./country-flag";

type DashboardUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export async function DashboardContent({ user }: { user: DashboardUser }) {
  const shops = await getOwnerDashboard(user.id);
  const claimable = await db.shop.findMany({
    where: { ownerId: null, status: { in: ["ACTIVE", "PENDING"] } },
    include: { country: { select: { slug: true, flag: true } } },
    orderBy: { name: "asc" },
    take: 60,
  });
  // entities the user can attach services to (owned shops + claimed providers)
  const [ownedShops, claimedProviders, bdCountry] = await Promise.all([
    db.shop.findMany({ where: { ownerId: user.id, status: "ACTIVE" }, select: { id: true, name: true, key: true, country: { select: { currencySymbol: true } } } }),
    db.provider.findMany({ where: { claimedById: user.id, claimStatus: "APPROVED", status: "ACTIVE" }, select: { id: true, name: true } }),
    getCountry("bd"),
  ]);
  const ownedEntities = [
    ...ownedShops.map((s) => ({ kind: "SHOP" as const, id: s.id, name: s.name })),
    ...claimedProviders.map((p) => ({ kind: "PROVIDER" as const, id: p.id, name: p.name })),
  ];
  const currencySymbol = ownedShops[0]?.country.currencySymbol ?? bdCountry?.currencySymbol ?? "৳";

  return (
    <div className="w-full min-w-0">
      {/* header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <LayoutDashboard className="size-6" />
          </span>
          <div>
            <h1 className="text-lg font-bold tracking-tight">Business dashboard</h1>
            <p className="text-xs text-muted-foreground">
              {user.name} · tools are based on the shops and provider listings linked to this account
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
          {ownedShops.length ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">{ownedShops.length} owned shop{ownedShops.length === 1 ? "" : "s"}</span> : null}
          {claimedProviders.length ? <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">{claimedProviders.length} claimed provider{claimedProviders.length === 1 ? "" : "s"}</span> : null}
        </div>
      </div>

      {ownedEntities.length ? (
        <div className="mb-8 space-y-4">
          {ownedShops.length ? <ApiKeyManager shopKeys={ownedShops.map((s) => s.key)} /> : null}
          <ServicesManager ownedEntities={ownedEntities} currencySymbol={currencySymbol} />
        </div>
      ) : null}

      {!shops.length ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-dashed p-8 text-center">
            <Store className="mx-auto size-10 text-muted-foreground" />
            <h2 className="mt-3 text-base font-bold">No shop linked to your account yet</h2>
            <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
              Claim the shop you run and unlock competitor analysis: where your prices beat the market,
              where they don&apos;t, and exactly what to reprice. Only unclaimed shops are listed.
            </p>
          </div>
          <div className="rounded-2xl border p-4">
            <h3 className="mb-3 text-sm font-bold uppercase tracking-wide">Claim a shop</h3>
            {claimable.length ? (
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {claimable.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 rounded-xl border p-2.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <ShopDot color={s.color} />
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold">{s.name}</span>
                        <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><CountryFlag flag={s.country.flag} slug={s.country.slug} /> {s.country.slug}</span>
                      </span>
                    </span>
                    <ClaimButton shopId={s.id} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">All listed shops already have owners.</p>
            )}
          </div>
          <div className="rounded-2xl border bg-muted/30 p-4 text-[13px] leading-relaxed text-muted-foreground">
            <p className="font-semibold text-foreground">Why claim your shop?</p>
            <p className="mt-1">
              MyPriceLens compares your listed prices with other shops. The dashboard shows your position —
              cheapest-on count, average gap vs the market best, out-of-stock flags and the money you could recover
              by matching the best price on each listing.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {shops.map((shop) => (
            <section key={shop.id} className="space-y-4">
              {/* shop header + KPIs */}
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold tracking-tight">
                  <span>{shop.countryFlag}</span> {shop.name}
                </h2>
                <Link
                  href={`/${shop.countrySlug}/community/shops`}
                  className="flex items-center gap-0.5 text-[11px] font-semibold text-primary hover:underline"
                >
                  public page <ChevronRight className="size-3" />
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <Kpi label="Listings" value={shop.stats.tracked} icon={<PackageCheck className="size-3.5" />} />
                <Kpi
                  label="Cheapest on" value={shop.stats.cheapestOn} icon={<BadgeCheck className="size-3.5 text-emerald-600" />}
                  tone="emerald" hint="incl. sole-carrier items"
                />
                <Kpi label="Above market" value={shop.stats.aboveMarket} icon={<TrendingUp className="size-3.5 text-rose-600" />} tone="rose" />
                <Kpi
                  label="Avg gap vs best" value={shop.stats.avgGapPct != null ? fmtPctSafe(shop.stats.avgGapPct) : "—"}
                  icon={shop.stats.avgGapPct != null && shop.stats.avgGapPct > 0 ? <ArrowUp className="size-3.5 text-rose-600" /> : <ArrowDown className="size-3.5 text-emerald-600" />}
                />
                <Kpi
                  label="Reprice upside" value={fmtMoney(shop.stats.potentialSavings, { currencySymbol: shop.currencySymbol })}
                  icon={<Wallet className="size-3.5 text-amber-600" />} tone="amber"
                  hint="matching best on every listing"
                />
              </div>

              {/* competitor table */}
              <div className="overflow-hidden rounded-2xl border">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                    Where you stand vs the market — worst gaps first
                  </p>
                  <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Eye className="size-3" /> published provider prices only · freshness checked
                  </p>
                </div>
                <div className="max-h-[28rem] overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-background text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                      <tr className="border-b">
                        <th className="px-3 py-2 font-medium">Product</th>
                        <th className="px-3 py-2 font-medium">My price</th>
                        <th className="px-3 py-2 font-medium">Market best</th>
                        <th className="px-3 py-2 font-medium">Gap</th>
                        <th className="hidden px-3 py-2 font-medium sm:table-cell">Beaten by</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shop.listings.map((l) => (
                        <tr key={l.productId} className="border-b last:border-0 hover:bg-accent/50">
                          <td className="px-3 py-2.5">
                            <Link href={`/${shop.countrySlug}/marketplace/products/${l.productSlug}`} className="flex items-center gap-2 font-medium hover:text-primary">
                              <span className="text-base">{l.emoji}</span>
                              <span className="min-w-0">
                                <span className="block max-w-44 truncate">{l.productName}</span>
                                <span className="block text-[10px] font-normal text-muted-foreground">{l.unit} · {l.categoryName}</span>
                              </span>
                            </Link>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="font-bold tabular-nums">
                              {l.myPrice != null ? fmtMoney(l.myPrice, { currencySymbol: shop.currencySymbol }) : "—"}
                            </span>
                            {!l.myInStock && l.myPrice != null ? (
                              <span className="ml-1 rounded bg-rose-100 px-1 py-0.5 text-[9px] font-bold uppercase text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">oos</span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                            {l.marketBest != null ? (
                              <>
                                {fmtMoney(l.marketBest, { currencySymbol: shop.currencySymbol })}
                                <span className="block text-[10px]">{l.marketBestShop}</span>
                              </>
                            ) : "—"}
                          </td>
                          <td className="px-3 py-2.5">
                            {l.gapPct != null ? (
                              <DeltaBadge pct={-l.gapPct} currency={{ currencySymbol: shop.currencySymbol }} />
                            ) : (
                              <span className="text-[11px] text-muted-foreground">
                                {l.competitors.length ? "n/a" : "sole carrier"}
                              </span>
                            )}
                          </td>
                          <td className="hidden px-3 py-2.5 sm:table-cell">
                            <span className="flex flex-wrap items-center gap-1.5">
                              {l.competitors.slice(0, 3).map((comp, i) => (
                                <span key={i} className={cnTag(comp.price, l.myPrice)}>
                                  <span className="max-w-20 truncate">{comp.shopName}</span>
                                  <span className="font-bold tabular-nums">{fmtMoney(comp.price, { currencySymbol: shop.currencySymbol })}</span>
                                </span>
                              ))}
                              {l.competitors.length === 0 ? <span className="text-[11px] text-muted-foreground">no rivals yet</span> : null}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* insights */}
              <div className="grid gap-2.5 sm:grid-cols-3">
                <Insight
                  tone={shop.stats.avgGapPct != null && shop.stats.avgGapPct > 0 ? "rose" : "emerald"}
                  icon={shop.stats.avgGapPct != null && shop.stats.avgGapPct > 0 ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
                  title={shop.stats.avgGapPct != null && shop.stats.avgGapPct > 0 ? "You're pricier on average" : "You're competitive"}
                  body={
                    shop.stats.avgGapPct != null && shop.stats.avgGapPct > 0
                      ? `On listings where you're beaten, you average ${fmtPctSafe(shop.stats.avgGapPct)} above the market best price. Start with the top rows — the table is sorted by gap.`
                      : "Your prices are at or below the market best on average. Watch the table for new undercutters as prices change."
                  }
                />
                <Insight
                  tone="amber"
                  icon={<PackageCheck className="size-4" />}
                  title={`${shop.stats.oos} out-of-stock item${shop.stats.oos === 1 ? "" : "s"}`}
                  body="Out-of-stock listings still show your last price. Restock to re-enter the best-price race — your position updates when new prices are available."
                />
                <Insight
                  tone="sky"
                  icon={<Wallet className="size-4" />}
                  title="Reprice upside"
                  body={`Matching the current best price on every beaten listing would improve your competitiveness — worth about ${fmtMoney(shop.stats.potentialSavings, { currencySymbol: shop.currencySymbol })} across the basket.`}
                />
              </div>
            </section>
          ))}

          {/* also allow claiming more shops */}
          {claimable.length ? (
            <section>
              <SectionHeader title="Claim another shop" icon={<Store className="size-4.5 text-primary" />} />
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {claimable.slice(0, 8).map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 rounded-xl border p-2.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <ShopDot color={s.color} />
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-semibold">{s.name}</span>
                        <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><CountryFlag flag={s.country.flag} slug={s.country.slug} /> {s.country.slug}</span>
                      </span>
                    </span>
                    <ClaimButton shopId={s.id} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}

function cnTag(price: number, myPrice: number | null): string {
  const cheaper = myPrice == null || price < myPrice;
  return `flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
    cheaper
      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
      : "bg-muted text-muted-foreground"
  }`;
}

function Kpi({ label, value, icon, tone, hint }: { label: string; value: React.ReactNode; icon: React.ReactNode; tone?: "emerald" | "rose" | "amber"; hint?: string }) {
  const toneCls =
    tone === "emerald" ? "border-emerald-200 dark:border-emerald-900" :
    tone === "rose" ? "border-rose-200 dark:border-rose-900" :
    tone === "amber" ? "border-amber-200 dark:border-amber-900" : "";
  return (
    <div className={`rounded-xl border bg-card p-3 ${toneCls}`}>
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {icon} {label}
      </div>
      <div className="mt-1 text-xl font-bold tabular-nums">{value}</div>
      {hint ? <div className="text-[9px] text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

function Insight({ tone, icon, title, body }: { tone: "emerald" | "rose" | "amber" | "sky"; icon: React.ReactNode; title: string; body: string }) {
  const cls = {
    emerald: "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30",
    rose: "border-rose-200 bg-rose-50/60 dark:border-rose-900 dark:bg-rose-950/30",
    amber: "border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30",
    sky: "border-sky-200 bg-sky-50/60 dark:border-sky-900 dark:bg-sky-950/30",
  }[tone];
  return (
    <div className={`rounded-xl border p-3.5 ${cls}`}>
      <p className="flex items-center gap-1.5 text-[13px] font-bold">
        {icon} {title}
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}

// claim button (client island)
function ClaimButton({ shopId }: { shopId: string }) {
  return <DashClaimButton shopId={shopId} />;
}
