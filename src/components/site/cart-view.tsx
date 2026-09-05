"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Loader2, ShoppingCart, Trash2, Sparkles, MapPinned, Truck, Split, Store, Info, BadgeCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { fmtMoney } from "@/lib/format";
import { makeT, type Lang } from "@/lib/i18n";
import { useCart, type CartItem } from "./cart";
import { DeltaBadge, ShopDot } from "./shared";
import { ProductImage } from "./product-image";
import { QuickViewButton } from "./quick-view";
import { AddToCartButton } from "./cart";
import { AdSlot } from "./ad-slot";
import { CountryFlag } from "./country-flag";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type Delivery = {
  mode: string;
  amount: number;
  minOrder: number | null;
  freeOver: number | null;
  note: string | null;
};

type Summary = {
  currencySymbol: string;
  items: {
    slug: string;
    name: string;
    emoji: string;
    imageUrl: string | null;
    unit: string;
    weightKg: number;
    bestPrice: number | null;
    bestShop: { id: string; name: string; color: string } | null;
    unitPriceLabel: string | null;
    dayPct: number | null;
    providerCount: number;
    consensus: { price: number; count: number; reporters: number } | null;
    providers: { shopId: string; shopName: string; shopColor: string; price: number; inStock: boolean }[];
  }[];
  shopTotals: {
    shopId: string; shopName: string; shopColor: string; total: number | null; complete: number; items: number;
    delivery: Delivery | null;
    deliveryCharge: number | null;
    grandTotal: number | null;
  }[];
  smart: { total: number | null; cheapestSingleShop: number | null; savings: number | null; missing: number };
  plan: {
    split: {
      shops: { shopId: string; shopName: string; shopColor: string; subtotal: number; deliveryCharge: number; freeOver: number | null; note: string | null }[];
      itemsTotal: number | null;
      deliveryTotal: number | null;
      grandTotal: number | null;
      shopCount: number;
    };
    single: {
      shopId: string | null; shopName: string | null; shopColor: string | null;
      subtotal: number | null; deliveryCharge: number | null; grandTotal: number | null;
    };
    advice: "split" | "single" | "same" | "none";
    adviceNote: string;
    savings: number | null;
  };
};

function deliveryLabel(d: Delivery | null): string {
  if (!d) return "—";
  if (d.mode === "FREE") return "Free";
  if (d.mode === "FIXED") return `Flat ${fmtMoney(d.amount, { currencySymbol: "৳" })}`;
  if (d.mode === "PER_KG") return `${fmtMoney(d.amount, { currencySymbol: "৳" })}/kg`;
  if (d.mode === "PERCENT") return `${d.amount}% of order`;
  return "—";
}

// Cart page content — country-level basket with fresh prices, per-shop totals
// INCLUDING each shop's delivery charge, and the smart delivery plan that
// compares "split across shops" vs "one shop for everything".
export function CartClient({
  countrySlug,
  countryName,
  flag,
  currencySymbol,
  lang = "en",
}: {
  countrySlug: string;
  countryName: string;
  flag: string;
  currencySymbol: string;
  lang?: Lang;
}) {
  const { items, remove, clear } = useCart(countrySlug);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const { toast } = useToast();
  const c = { slug: countrySlug, currencySymbol, flag };
  const t = makeT(lang);

  const refresh = useCallback(async () => {
    if (!items.length) {
      setSummary(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/cart/summary", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ country: countrySlug, slugs: items.map((i) => i.slug) }),
      });
      const json = await res.json();
      setSummary(res.ok ? json : null);
    } catch {
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [items, countrySlug]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (!items.length) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl"><CountryFlag flag={flag} slug={countrySlug} /> {t("cart.title")}</h1>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
            {t("cart.livesNote")}
          </p>
        </div>
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed py-16 text-center">
          <ShoppingCart className="size-10 text-muted-foreground" />
          <p className="text-sm font-semibold">Your {countryName} cart is empty</p>
          <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
            Tap <PlusHint /> on any product to park it here. We compare every shop&apos;s delivery charge and
            build the smartest plan — split or single store.
          </p>
          <Button asChild className="rounded-full">
            <Link href={`/${countrySlug}/marketplace/products`}>{t("cart.browse")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const plan = summary?.plan;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl"><CountryFlag flag={flag} slug={countrySlug} /> {t("cart.title")}</h1>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
            {items.length} item{items.length === 1 ? "" : "s"} · country-level and account-free.
            {loading ? <span className="ml-1.5 inline-flex items-center gap-1"><Loader2 className="size-3 animate-spin" /> refreshing prices…</span> : null}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="rounded-full" onClick={refresh} disabled={loading}>
            <Loader2 className={loading ? "mr-1 size-3.5 animate-spin" : "hidden"} />
            Refresh prices
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full text-muted-foreground"
            onClick={() => setConfirmClear(true)}
          >
            <Trash2 className="mr-1 size-3.5" /> Clear
          </Button>
        </div>
      </div>

      {summary ? (
        <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
          {/* items */}
          <div className="min-w-0 space-y-2">
            {summary.items.map((it) => {
              const best = it.bestShop;
              return (
                <div key={it.slug} className="flex items-center gap-2.5 rounded-xl border bg-card px-2.5 py-2.5 sm:px-3">
                  <Link href={`/${countrySlug}/marketplace/products/${it.slug}`} className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                    <ProductImage src={it.imageUrl} alt={it.name} emoji={it.emoji} size="sm" />
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold leading-tight sm:text-sm">{it.name}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        {it.unit}
                        {it.providerCount > 0 ? ` · ${it.providerCount} shop${it.providerCount === 1 ? "" : "s"}` : " · community only"}
                      </span>
                      {it.unitPriceLabel ? (
                        <span className="mt-0.5 block text-[10px] text-muted-foreground/70">{it.unitPriceLabel}</span>
                      ) : null}
                      {it.consensus ? (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50/70 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                          <UsersIcon /> community {fmtMoney(it.consensus.price, c)} · {it.consensus.count} reports
                        </span>
                      ) : null}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-bold tabular-nums sm:text-[15px]">
                        {it.bestPrice != null ? fmtMoney(it.bestPrice, c) : "—"}
                      </div>
                      {best ? (
                        <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-muted-foreground">
                          <ShopDot color={best.color} />
                          <span className="max-w-24 truncate">{best.name}</span>
                        </div>
                      ) : (
                        <div className="mt-0.5 text-[10px] text-muted-foreground">no provider</div>
                      )}
                    </div>
                    <div className="hidden shrink-0 sm:block">
                      <DeltaBadge pct={it.dayPct} currency={c} />
                    </div>
                  </Link>
                  <div className="flex shrink-0 flex-col items-center gap-1">
                    <QuickViewButton country={c} slug={it.slug} name={it.name} />
                    <button
                      onClick={() => remove(it.slug)}
                      aria-label={`Remove ${it.name}`}
                      className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/60"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* basket totals sidebar */}
          <aside className="min-w-0 space-y-3 self-start lg:sticky lg:top-20">
            {/* ---- the smart delivery plan ---- */}
            {plan ? (
              <div className={cn(
                "rounded-2xl border p-4",
                plan.advice === "split"
                  ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30"
                  : "border-primary/25 bg-primary/[0.04]"
              )}>
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-primary">
                  <Sparkles className="size-4" /> {t("cart.smartPlan")}
                </h2>

                {/* plan A — split */}
                <div className={cn(
                  "mt-3 rounded-xl border bg-card p-3",
                  plan.advice === "split" && "border-emerald-300 dark:border-emerald-800"
                )}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[13px] font-bold">
                      <Split className="size-3.5 text-primary" /> Split across {plan.split.shopCount} shop{plan.split.shopCount === 1 ? "" : "s"}
                      {plan.advice === "split" ? (
                        <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">smartest</span>
                      ) : null}
                    </p>
                    <p className="text-[15px] font-bold tabular-nums">
                      {plan.split.grandTotal != null ? fmtMoney(plan.split.grandTotal, c) : "—"}
                    </p>
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {plan.split.shops.map((s) => (
                      <li key={s.shopId} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <ShopDot color={s.shopColor} />
                          <span className="truncate font-medium">{s.shopName}</span>
                          <span className="shrink-0 text-muted-foreground">{fmtMoney(s.subtotal, c)}</span>
                        </span>
                        <span className={cn(
                          "shrink-0 rounded-full px-1.5 py-0.5 font-semibold tabular-nums",
                          s.deliveryCharge === 0
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-muted text-muted-foreground"
                        )}>
                          {s.deliveryCharge === 0 ? "free delivery" : `+${fmtMoney(s.deliveryCharge, c)} delivery`}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 flex items-center justify-between gap-2 border-t pt-1.5 text-[10px] text-muted-foreground">
                    <span>items {fmtMoney(plan.split.itemsTotal, c)}</span>
                    <span>delivery {fmtMoney(plan.split.deliveryTotal, c)}</span>
                  </p>
                </div>

                {/* plan B — single store */}
                <div className={cn(
                  "mt-2 rounded-xl border bg-card p-3",
                  plan.advice === "single" && "border-emerald-300 dark:border-emerald-800"
                )}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[13px] font-bold">
                      <Store className="size-3.5 text-primary" /> One shop — {plan.single.shopName ?? "—"}
                      {plan.advice === "single" ? (
                        <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">smartest</span>
                      ) : null}
                    </p>
                    <p className="text-[15px] font-bold tabular-nums">
                      {plan.single.grandTotal != null ? fmtMoney(plan.single.grandTotal, c) : "—"}
                    </p>
                  </div>
                  <p className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>items {fmtMoney(plan.single.subtotal, c)}</span>
                    <span className={cn(
                      "rounded-full px-1.5 py-0.5 font-semibold tabular-nums",
                      plan.single.deliveryCharge === 0
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "bg-muted"
                    )}>
                      {plan.single.deliveryCharge == null
                        ? "delivery —"
                        : plan.single.deliveryCharge === 0
                          ? "free delivery"
                          : `+${fmtMoney(plan.single.deliveryCharge, c)} delivery`}
                    </span>
                  </p>
                </div>

                {/* the advice line */}
                <p className={cn(
                  "mt-2.5 flex items-start gap-1.5 rounded-xl px-2.5 py-2 text-[12px] font-medium leading-snug",
                  plan.advice === "split" || plan.advice === "single"
                    ? "bg-emerald-600/10 text-emerald-700 dark:text-emerald-300"
                    : "bg-muted/60 text-foreground/80"
                )}>
                  {plan.advice === "split" || plan.advice === "single" ? (
                    <BadgeCheck className="mt-0.5 size-3.5 shrink-0" />
                  ) : (
                    <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  )}
                  {plan.adviceNote}
                </p>

                <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
                  Delivery charges use each shop&apos;s published model (flat / per-kg / percent) with
                  free-over thresholds — estimated basket weight{" "}
                  {fmtMoney(summary.items.reduce((a, b) => a + b.weightKg, 0), { currencySymbol: "" })}kg.
                </p>
              </div>
            ) : null}

            {/* ad slot */}
            <AdSlot placement="cart-aside" variant="aside" />

            {/* per-shop totals with delivery */}
            <div className="rounded-2xl border p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
                <Truck className="size-4 text-primary" /> {t("cart.basketTotals")}
              </h2>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                Whole cart at one shop — subtotal + that shop&apos;s delivery charge. Cheapest complete
                basket with delivery first.
              </p>
              <ul className="mt-3 space-y-1.5">
                {summary.shopTotals.map((s, i) => (
                  <li
                    key={s.shopId}
                    className={cn(
                      "rounded-lg px-2.5 py-2 text-sm",
                      s.grandTotal != null && i === 0 ? "bg-emerald-50 dark:bg-emerald-950/30" : "bg-muted/40"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <ShopDot color={s.shopColor} />
                        <span className="truncate font-medium">{s.shopName}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        {s.grandTotal != null ? (
                          <>
                            <span className="block font-bold tabular-nums">{fmtMoney(s.grandTotal, c)}</span>
                            {i === 0 ? (
                              <span className="block text-[9px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                                cheapest with delivery
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span className="block text-[11px] text-muted-foreground">
                            {s.complete}/{summary.items.length} available
                          </span>
                        )}
                      </span>
                    </div>
                    {s.total != null ? (
                      <p className="mt-1 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                        <span>items {fmtMoney(s.total, c)} · {deliveryLabel(s.delivery)}</span>
                        <span>
                          {s.deliveryCharge == null
                            ? "delivery N/A"
                            : s.deliveryCharge === 0
                              ? "delivery free"
                              : `delivery +${fmtMoney(s.deliveryCharge, c)}`}
                        </span>
                      </p>
                    ) : null}
                    {s.delivery?.note ? (
                      <p className="mt-0.5 truncate text-[9px] text-muted-foreground/70">{s.delivery.note}</p>
                    ) : null}
                  </li>
                ))}
                {!summary.shopTotals.length ? (
                  <li className="py-3 text-center text-xs text-muted-foreground">No provider carries these items yet.</li>
                ) : null}
              </ul>
              {summary.smart.missing > 0 ? (
                <p className="mt-3 flex items-center gap-1 border-t pt-2 text-[11px] text-amber-600 dark:text-amber-400">
                  <MapPinned className="size-3" /> {summary.smart.missing} item{summary.smart.missing === 1 ? "" : "s"} not stocked anywhere right now
                </p>
              ) : null}
            </div>
          </aside>
        </div>
      ) : (
        <div className="flex h-40 items-center justify-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      )}

      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Clear your cart?"
        description={`Remove all ${items.length} item${items.length === 1 ? "" : "s"} from this device.`}
        confirmLabel="Clear cart"
        onConfirm={() => {
          clear();
          setConfirmClear(false);
          toast({ title: "Cart cleared" });
        }}
      />
    </div>
  );
}

function PlusHint() {
  return <span className="inline-flex items-center rounded bg-muted px-1 font-mono text-[10px] font-bold">+ cart</span>;
}

function UsersIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="size-2.5" aria-hidden>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export { AddToCartButton };
export type { CartItem };
