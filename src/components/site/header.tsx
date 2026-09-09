"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Search, Globe, ChevronDown, Menu, X, Sun, Moon, Monitor, LogIn, LogOut,
  User, TrendingUp, ShoppingCart, Store, LayoutDashboard, Boxes, Wheat, Bell, Check, LifeBuoy, UserRoundPlus,
  LayoutGrid, Flame, ChevronRight, Calculator, Users, Megaphone, Sparkles, Plus, Activity,
  BookOpen, MessageCircle, PackageSearch, Radio,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { fmtMoney } from "@/lib/format";
import { makeT, LANGS, type Lang } from "@/lib/i18n";
import { useCart } from "./cart";
import { useAuthModal } from "./auth-store";
import { useUiModal } from "./modal-store";
import { ProductImage } from "./product-image";
import { DeltaBadge } from "./shared";
import { BrandMark } from "./brand-mark";
import { CountryFlag } from "./country-flag";
import type { ActivityActor } from "@/lib/activity-social";
import { activityActorKey, useSelectedActivityActor, useSocialIdentity } from "./social-identity-store";

type CountryLite = { slug: string; name: string; code?: string; flag: string; currencySymbol?: string };
type UserLite = { name: string; role: string; roles: string[] } | null;

type Suggestion = {
  slug: string;
  name: string;
  emoji: string;
  imageUrl: string | null;
  unit: string;
  categoryName: string;
  bestPrice: number | null;
  bestShop: string | null;
};

// Mega-menu payload (built server-side per country — see getMegaMenuData)
type MegaNode = {
  slug: string;
  name: string;
  emoji: string;
  count: number;
  units: string[];
  subs: { slug: string; name: string; emoji: string; count: number; units: string[]; brands: string[] }[];
};
type MegaTrending = { slug: string; name: string; emoji: string; imageUrl: string | null; bestPrice: number | null; dayPct: number | null; unit: string }[];
export type MegaMenu = {
  tree: MegaNode[];
  trending: MegaTrending;
  trends: {
    marketChange7: number | null;
    movers: { slug: string; name: string; emoji: string; dayPct: number | null; bestPrice: number | null; unit: string }[];
    heat: { slug: string; name: string; emoji: string; change7: number | null; count: number }[];
  };
  market: {
    openOffers: number;
    bids: number;
    producers: number;
    services: number;
    latestOffers: { id: string; title: string; unit: string; askingPrice: number; quantity: number; bids: number; producer: string }[];
  };
  providers: {
    shops: number;
    byType: { type: string; label: string; emoji: string; count: number; href: string }[];
    verified: number;
    services: number;
  };
} | null;

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

// ---------------------------------------------------------------------------
// Notification bell — price alerts for watched products (signed-in users)
// ---------------------------------------------------------------------------
function NotificationsBell() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const res = await fetch("/api/notifications", { signal: controller.signal });
      if (!res.ok) return;
      const json = await res.json();
      if (controller.signal.aborted) return;
      setSignedIn(Boolean(json.signedIn));
      setItems(json.items ?? []);
      setUnread(json.unread ?? 0);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    // The bell is desktop-only. Do no polling while it cannot be seen, and
    // schedule after completion so slow responses never stack up requests.
    const desktop = window.matchMedia("(min-width: 64rem)");
    let timer: ReturnType<typeof setTimeout> | undefined;
    let generation = 0;
    const visible = () => document.visibilityState === "visible" && desktop.matches;
    const sync = () => {
      const current = ++generation;
      clearTimeout(timer);
      request.current?.abort();
      if (!visible()) return;
      const poll = async () => {
        await load();
        if (current === generation && visible()) timer = setTimeout(poll, 60_000);
      };
      timer = setTimeout(poll, 0);
    };
    document.addEventListener("visibilitychange", sync);
    desktop.addEventListener("change", sync);
    sync();
    return () => {
      ++generation;
      clearTimeout(timer);
      request.current?.abort();
      document.removeEventListener("visibilitychange", sync);
      desktop.removeEventListener("change", sync);
    };
  }, [load]);

  const markAll = async () => {
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "readAll" }),
    });
    load();
  };

  const markOne = async (id: string) => {
    await fetch("/api/notifications", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "read", id }),
    });
    load();
  };

  if (!signedIn) return null;

  return (
    <DropdownMenu open={open} onOpenChange={(v) => { setOpen(v); if (v) load(); }}>
      <DropdownMenuTrigger asChild>
        <button
          className="relative flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
          title="Notifications"
        >
          <Bell className="size-4" />
          {unread > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[92vw] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-xs font-bold uppercase tracking-wide">Notifications</span>
          {unread > 0 ? (
            <button onClick={markAll} className="flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline">
              <Check className="size-3" /> Mark all read
            </button>
          ) : null}
        </div>
        {items.length ? (
          <ul className="max-h-80 overflow-y-auto py-1">
            {items.slice(0, 10).map((n) => (
              <li key={n.id}>
                <Link
                  href={n.link ?? "/me/activity"}
                  onClick={() => { markOne(n.id); setOpen(false); }}
                  className={cn(
                    "block px-3 py-2.5 hover:bg-accent",
                    !n.readAt && "bg-primary/5"
                  )}
                >
                  <span className="flex items-start gap-2">
                    <span className={cn(
                      "mt-1 size-1.5 shrink-0 rounded-full",
                      n.type === "PRICE_MOVE" ? "bg-emerald-500" : n.type === "SYSTEM" ? "bg-sky-500" : "bg-amber-500"
                    )} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold">{n.title}</span>
                      <span className="block line-clamp-2 text-[11px] leading-snug text-muted-foreground">{n.body}</span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-8 text-center text-xs text-muted-foreground">
            No notifications yet. Watch a product (♥ on its page) to get price alerts.
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------------------------------------------------------------------------
// Compact, anchored mega-menu panels for the four-item country navigation.
// ---------------------------------------------------------------------------
function TrendsPanel({ country, mega, t }: { country: string; mega: NonNullable<MegaMenu>; t: ReturnType<typeof makeT> }) {
  const c = country;
  return (
    <div className="grid h-[340px] max-h-[min(76vh,540px)] overflow-y-auto lg:grid-cols-[1.4fr_1fr_1fr]">
      <section className="flex min-h-0 flex-col overflow-y-auto p-4">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          <TrendingUp className="size-3.5 text-primary" /> {t("mega.trendsTitle")}
        </p>
        <ul className="mt-2 space-y-1">
          {mega.trends.movers.slice(0, 5).map((m) => (
            <li key={m.slug}>
              <Link href={`/${c}/marketplace/products/${m.slug}`} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 hover:bg-accent">
                <span className="text-base" aria-hidden>{m.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold leading-tight">{m.name}</span>
                  <span className="block text-[10px] text-muted-foreground">{m.unit}</span>
                </span>
                <DeltaBadge pct={m.dayPct} currency={{ currencySymbol: "" }} />
              </Link>
            </li>
          ))}
        </ul>
        <Link href={`/${c}/trends/changes`} className="mt-3 flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline">
          See all price changes <ChevronRight className="size-3" />
        </Link>
      </section>
      <section className="flex min-h-0 flex-col overflow-y-auto border-l p-4">
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Category heat · 7d</p>
        <ul className="mt-2 space-y-1.5">
          {mega.trends.heat.slice(0, 5).map((h) => (
            <li key={h.slug}>
              <Link href={`/${c}/marketplace/products?category=${h.slug}`} className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-accent">
                <span aria-hidden>{h.emoji}</span>
                <span className="min-w-0 flex-1 truncate text-[12px] font-medium">{h.name}</span>
                <DeltaBadge pct={h.change7} currency={{ currencySymbol: "" }} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex min-h-0 flex-col justify-between gap-3 overflow-y-auto border-l bg-muted/30 p-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Market index · 7d</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums">100</span>
            <DeltaBadge pct={mega.trends.marketChange7} currency={{ currencySymbol: "" }} />
          </div>
          <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
            Day 1 = 100 across everyday staples. See the full index and changes on the Trends page.
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Link href={`/${c}/trends/overview`} className="flex items-center justify-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent">
            <TrendingUp className="size-3" /> Trends overview
          </Link>
          <Link href={`/${c}/trends/changes`} className="flex items-center justify-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent">
            Price changes
          </Link>
        </div>
      </section>
    </div>
  );
}

function ProvidersPanel({ country, mega, t }: { country: string; mega: NonNullable<MegaMenu>; t: ReturnType<typeof makeT> }) {
  const c = country;
  const { openUiModal } = useUiModal();
  return (
    <div className="grid h-[340px] max-h-[min(76vh,540px)] overflow-y-auto lg:grid-cols-[1.6fr_1fr]">
      <section className="flex min-h-0 flex-col overflow-y-auto p-4">
        <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{t("mega.providersTitle")}</p>
        <div className="mt-2 grid grid-cols-2 gap-1.5 xl:grid-cols-3">
          <Link href={`/${c}/community/shops`} className="flex items-center gap-2 rounded-lg border bg-card px-2.5 py-2 hover:bg-accent">
            <span className="text-base" aria-hidden>🛒</span>
            <span className="min-w-0">
              <span className="block text-[12px] font-semibold">Shops</span>
              <span className="block text-[10px] text-muted-foreground">{mega.providers.shops} price sources</span>
            </span>
          </Link>
          {mega.providers.byType.map((g) => (
            <Link key={g.type} href={`/${c}/community${g.href}`} className="flex items-center gap-2 rounded-lg border bg-card px-2.5 py-2 hover:bg-accent">
              <span className="text-base" aria-hidden>{g.emoji}</span>
              <span className="min-w-0">
                <span className="block truncate text-[12px] font-semibold">{g.label}</span>
                <span className="block text-[10px] text-muted-foreground">{g.count} listed</span>
              </span>
            </Link>
          ))}
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Sparkles className="size-3 text-primary" />
          {mega.providers.verified} verified · {mega.providers.services} services listed across the network
        </p>
      </section>
      <section className="flex min-h-0 flex-col justify-between gap-3 overflow-y-auto border-l bg-muted/30 p-4">
        <p className="text-[11px] leading-snug text-muted-foreground">
          Every provider gets a public page — services, coverage, contact and delivery models. Claim yours to manage it.
        </p>
        <div className="flex flex-col gap-1.5">
          <button
            onClick={() => openUiModal("submit-source", { type: "shop" })}
            className="flex items-center justify-center gap-1 rounded-full bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
          >
            <Plus className="size-3" /> Submit a provider
          </button>
          <Link href={`/${c}/community`} className="flex items-center justify-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent">
            <Users className="size-3" /> Community
          </Link>
        </div>
      </section>
    </div>
  );
}

function MarketplaceMegaPanel({ country, currencySymbol, mega }: { country: string; currencySymbol: string; mega: NonNullable<MegaMenu> }) {
  return (
    <div className="grid h-[340px] max-h-[min(76vh,540px)] overflow-y-auto lg:grid-cols-[1.25fr_1fr_1.1fr]">
      <section className="flex min-h-0 flex-col p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground"><LayoutGrid className="size-3.5 text-primary" /> Browse categories</p>
          <Link href={`/${country}/marketplace/products`} className="text-[10px] font-semibold text-primary hover:underline">All products</Link>
        </div>
        <div className="grid min-h-0 grid-cols-2 content-start gap-1.5 overflow-y-auto">
          {mega.tree.slice(0, 8).map((category) => (
            <Link key={category.slug} href={`/${country}/marketplace/products?category=${category.slug}`} className="group flex min-w-0 items-center gap-2 rounded-xl border bg-background px-2.5 py-2 hover:border-primary/25 hover:bg-accent/60">
              <span className="text-base" aria-hidden>{category.emoji}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-bold">{category.name}</span><span className="block text-[9px] tabular-nums text-muted-foreground">{category.count} products</span></span>
              <ChevronRight className="size-3 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      </section>
      <section className="flex min-h-0 flex-col border-t bg-muted/20 p-4 lg:border-l lg:border-t-0">
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground"><Flame className="size-3.5 text-orange-500" /> Products moving now</p>
        <ul className="min-h-0 space-y-1 overflow-y-auto">
          {mega.trending.slice(0, 5).map((product) => (
            <li key={product.slug}>
              <Link href={`/${country}/marketplace/products/${product.slug}`} className="flex items-center gap-2 rounded-xl p-1.5 hover:bg-accent">
                <ProductImage src={product.imageUrl} alt={product.name} emoji={product.emoji} size="xs" className="rounded-lg" />
                <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-bold">{product.name}</span><span className="block text-[9px] text-muted-foreground">{product.unit}</span></span>
                <span className="text-right"><span className="block text-[11px] font-bold tabular-nums">{product.bestPrice != null ? fmtMoney(product.bestPrice, { currencySymbol }) : "—"}</span><DeltaBadge pct={product.dayPct} currency={{ currencySymbol: "" }} /></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex min-h-0 flex-col border-t p-4 lg:border-l lg:border-t-0">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground"><Wheat className="size-3.5 text-amber-600" /> Open offers</p>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">{mega.market.openOffers} live</span>
        </div>
        <ul className="min-h-0 space-y-1 overflow-y-auto">
          {mega.market.latestOffers.slice(0, 4).map((offer) => (
            <li key={offer.id}>
              <Link href={`/${country}/marketplace/offers/${offer.id}`} className="block rounded-xl border bg-background px-2.5 py-2 hover:border-primary/25 hover:bg-accent/60">
                <span className="block truncate text-[11px] font-bold">{offer.title}</span>
                <span className="mt-0.5 flex items-center justify-between gap-2 text-[9px] text-muted-foreground"><span>{Math.round(offer.quantity).toLocaleString()} {offer.unit} · {offer.bids} bids</span><strong className="text-foreground">{fmtMoney(offer.askingPrice, { currencySymbol })}/{offer.unit}</strong></span>
              </Link>
            </li>
          ))}
          {!mega.market.latestOffers.length ? <li className="rounded-xl border border-dashed p-3 text-center text-[10px] text-muted-foreground">No open offers right now.</li> : null}
        </ul>
        <div className="mt-auto grid grid-cols-2 gap-1.5 pt-3">
          <Link href={`/${country}/marketplace/services`} className="flex items-center justify-center gap-1 rounded-full border bg-card px-2 py-1.5 text-[10px] font-semibold hover:bg-accent"><Boxes className="size-3" /> Services</Link>
          <Link href={`/${country}/marketplace/offers`} className="flex items-center justify-center gap-1 rounded-full bg-primary px-2 py-1.5 text-[10px] font-semibold text-primary-foreground hover:opacity-90"><Wheat className="size-3" /> All offers</Link>
        </div>
      </section>
    </div>
  );
}

function ActivityPanel({ country, mega }: { country: string; mega: NonNullable<MegaMenu> }) {
  const { openUiModal } = useUiModal();
  const views = [
    { label: "Pulse", detail: "Everything happening now", href: `/${country}/activity`, icon: Radio },
    { label: "Articles", detail: "Stories from the community", href: `/${country}/activity?view=articles`, icon: BookOpen },
    { label: "Provider prices", detail: "Published price updates", href: `/${country}/activity?kind=price`, icon: TrendingUp },
    { label: "Community reports", detail: "Prices reported by people", href: `/${country}/activity?kind=report`, icon: Users },
  ];

  return (
    <div className="grid h-[340px] max-h-[min(76vh,540px)] overflow-y-auto lg:grid-cols-[1.15fr_1fr_1fr]">
      <section className="flex min-h-0 flex-col overflow-y-auto p-4">
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
          <Activity className="size-3.5 text-primary" /> Browse activity
        </p>
        <div className="grid gap-1.5">
          {views.map(({ label, detail, href, icon: Icon }) => (
            <Link key={href} href={href} className="group flex items-center gap-2.5 rounded-xl border bg-background px-2.5 py-2 hover:border-primary/25 hover:bg-accent/60">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-bold">{label}</span>
                <span className="block truncate text-[9px] text-muted-foreground">{detail}</span>
              </span>
              <ChevronRight className="size-3 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          ))}
        </div>
      </section>

      <section className="flex min-h-0 flex-col overflow-y-auto border-l bg-muted/20 p-4">
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
          <Flame className="size-3.5 text-orange-500" /> Moving now
        </p>
        <ul className="min-h-0 space-y-1 overflow-y-auto">
          {mega.trends.movers.slice(0, 5).map((item) => (
            <li key={item.slug}>
              <Link href={`/${country}/marketplace/products/${item.slug}`} className="flex items-center gap-2 rounded-xl p-1.5 hover:bg-accent">
                <span className="text-base" aria-hidden>{item.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-bold">{item.name}</span>
                  <span className="block text-[9px] text-muted-foreground">{item.unit}</span>
                </span>
                <DeltaBadge pct={item.dayPct} currency={{ currencySymbol: "" }} />
              </Link>
            </li>
          ))}
        </ul>
        <Link href={`/${country}/trends/changes`} className="mt-3 flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline">
          See all price changes <ChevronRight className="size-3" aria-hidden />
        </Link>
      </section>

      <section className="flex min-h-0 flex-col justify-between gap-3 overflow-y-auto border-l p-4">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
            <MessageCircle className="size-3.5 text-primary" /> Join the conversation
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            Share a market update or publish an article for people following this country.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <div className="rounded-xl border bg-muted/20 p-2.5">
              <span className="block text-lg font-bold tabular-nums">{mega.providers.verified}</span>
              <span className="text-[9px] text-muted-foreground">verified providers</span>
            </div>
            <div className="rounded-xl border bg-muted/20 p-2.5">
              <span className="block text-lg font-bold tabular-nums">{mega.market.services}</span>
              <span className="text-[9px] text-muted-foreground">listed services</span>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => openUiModal("community-post", { country, tab: "update" })}
            className="flex items-center justify-center gap-1 rounded-full bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
          >
            <Plus className="size-3" aria-hidden /> Post an update
          </button>
          <Link href={`/${country}/marketplace/products`} className="flex items-center justify-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent">
            <PackageSearch className="size-3" aria-hidden /> Browse products
          </Link>
        </div>
      </section>
    </div>
  );
}

export function Header({
  countries,
  activeCountry,
  user,
  activityActors,
  siteName,
  maintenance,
  mega,
  lang,
}: {
  countries: CountryLite[];
  activeCountry: CountryLite;
  user: UserLite;
  activityActors: ActivityActor[];
  siteName: string;
  maintenance: boolean;
  mega?: MegaMenu;
  lang: Lang;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const t = makeT(lang);
  const [q, setQ] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [megaData, setMegaData] = useState<MegaMenu>(mega ?? null);
  const [megaLoading, setMegaLoading] = useState(false);
  const megaRequest = useRef<Promise<void> | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const { setTheme, theme } = useTheme();
  const { items: cartItems } = useCart(activeCountry.slug);

  const c = activeCountry.slug;
  const { openAuth } = useAuthModal();
  const { openUiModal } = useUiModal();
  const activeActor = useSelectedActivityActor(c, activityActors);
  const selectSocialIdentity = useSocialIdentity((state) => state.select);
  const clearSocialIdentity = useSocialIdentity((state) => state.clear);

  const loadMega = () => {
    if (megaData || megaRequest.current) return megaRequest.current;
    setMegaLoading(true);
    const request = fetch(`/api/mega-menu?country=${encodeURIComponent(c)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Mega menu request failed");
        setMegaData(await response.json() as NonNullable<MegaMenu>);
      })
      .catch(() => undefined)
      .finally(() => {
        megaRequest.current = null;
        setMegaLoading(false);
      });
    megaRequest.current = request;
    return request;
  };

  // mega menu state (desktop): hover + click, closes on navigation.
  // WHICH panel is open — every nav item is a mega trigger now.
  type Panel = "trends" | "marketplace" | "community" | "activity";
  const [megaPanel, setMegaPanel] = useState<Panel | null>(null);
  const [navReveal, setNavReveal] = useState<string | null>(null);
  const megaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (megaTimer.current) clearTimeout(megaTimer.current);
      setMegaPanel(null);
      setNavReveal(null);
    };
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, []);
  useEffect(() => {
    setMegaPanel(null);
    setNavReveal(null);
  }, [pathname]);
  useEffect(() => () => {
    if (megaTimer.current) clearTimeout(megaTimer.current);
  }, []);
  const openMegaNow = (panel: Panel) => {
    if (megaTimer.current) clearTimeout(megaTimer.current);
    setMegaPanel(panel);
    void loadMega();
  };
  const cancelMegaClose = () => {
    if (megaTimer.current) {
      clearTimeout(megaTimer.current);
      megaTimer.current = null;
    }
  };
  const closeMegaSoon = () => {
    cancelMegaClose();
    // The flyout is separated from its trigger by a small visual gutter, and
    // the trigger labels animate their width. Keep the state alive long enough
    // for a real pointer/focus transition instead of collapsing/resetting the
    // navigation while the pointer crosses that gap.
    megaTimer.current = setTimeout(() => { setMegaPanel(null); setNavReveal(null); megaTimer.current = null; }, 280);
  };

  // close the mega panel when clicking anywhere outside the header
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!megaPanel) return;
    const onDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) { setMegaPanel(null); setNavReveal(null); }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [megaPanel]);

  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(async () => {
      if (!q.trim()) {
        setSuggestions([]);
        setActiveSuggestion(-1);
        setOpen(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/search?country=${c}&q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const json = await res.json();
        setSuggestions(json.items ?? []);
        setActiveSuggestion(-1);
        setOpen(true);
      } catch (error) {
        // A newer keystroke cancels this request; leave its state to the newer
        // effect instead of briefly showing stale suggestions/loading.
        if (controller.signal.aborted) return;
        void error;
        setSuggestions([]);
        setActiveSuggestion(-1);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [q, c]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setOpen(false);
    router.push(`/${c}/marketplace/products?q=${encodeURIComponent(q)}`);
  };

  const switchCountry = (slug: string) => {
    document.cookie = `pl_country=${slug}; path=/; max-age=${365 * 24 * 3600}`;
    router.push(`/${slug}/marketplace/products`);
  };

  const switchLang = (code: string) => {
    document.cookie = `pl_lang=${code}; path=/; max-age=${365 * 24 * 3600}; samesite=lax`;
    // Root layouts persist across client refreshes. Keep the document language
    // truthful immediately while the cookie supplies the server value on reload.
    document.documentElement.lang = code === "bn" ? "bn" : "en";
    setMenuOpen(false);
    router.refresh();
  };

  const chooseSuggestion = (suggestion: Suggestion) => {
    setOpen(false);
    setActiveSuggestion(-1);
    router.push(`/${c}/marketplace/products/${suggestion.slug}`);
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    clearSocialIdentity();
    router.refresh();
  };

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const roles = user?.roles ?? [];
  const has = (r: string) => roles.includes(r);
  const isAdminRoute = has("ADMIN") && (pathname === "/admin" || pathname.startsWith("/admin/"));

  const nav: { panel: Panel | null; href: string; activePath: string; label: string; icon: typeof ShoppingCart }[] = [
    { panel: "trends", href: `/${c}/trends/overview`, activePath: `/${c}/trends`, label: t("nav.trends"), icon: TrendingUp },
    { panel: "marketplace", href: `/${c}/marketplace/products`, activePath: `/${c}/marketplace`, label: t("nav.market"), icon: Store },
    { panel: "community", href: `/${c}/community`, activePath: `/${c}/community`, label: t("nav.community"), icon: Users },
    { panel: "activity", href: `/${c}/activity`, activePath: `/${c}/activity`, label: t("nav.activity"), icon: Activity },
  ];

  const panelBody = (panel: Panel) => {
    if (!megaData) return <p className="p-5 text-center text-xs text-muted-foreground" role="status">Loading menu…</p>;
    switch (panel) {
      case "trends": return <TrendsPanel country={c} mega={megaData} t={t} />;
      case "marketplace": return (
        <MarketplaceMegaPanel country={c} currencySymbol={activeCountry.currencySymbol ?? ""} mega={megaData} />
      );
      case "community": return <ProvidersPanel country={c} mega={megaData} t={t} />;
      case "activity": return <ActivityPanel country={c} mega={megaData} />;
    }
  };

  return (
    <header ref={headerRef} className="sticky top-0 z-50 w-full border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      {maintenance ? (
        <div className="bg-amber-500 text-amber-950 px-4 py-1 text-center text-xs font-medium">
          Maintenance mode — data may be stale. See /admin/config.
        </div>
      ) : null}
      <div data-site-container className="mx-auto flex h-14 w-full max-w-6xl items-center gap-1 px-3 sm:px-4">
        {/* logo */}
        <Link href={`/${c}`} className="flex items-center gap-2 font-bold tracking-tight">
          <BrandMark className="size-8 shrink-0 drop-shadow-sm" />
          <span className="hidden text-[15px] sm:inline">{siteName}</span>
          {isAdminRoute ? (
            <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary" title="Administration">
              Admin
            </span>
          ) : null}
        </Link>

        {/* country switcher */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex h-9 min-w-11 shrink-0 items-center justify-center gap-1 rounded-full border border-primary/20 bg-card px-2 text-foreground shadow-sm transition-colors hover:border-primary/40 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${t("nav.country")}: ${activeCountry.name}`} title={`${t("nav.country")}: ${activeCountry.name}`}>
              <CountryFlag flag={activeCountry.flag} code={activeCountry.code} slug={activeCountry.slug} className="size-[18px] shrink-0" />
              <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44">
            <DropdownMenuLabel className="text-xs">{t("nav.country")}</DropdownMenuLabel>
            {countries.map((ct) => (
              <DropdownMenuItem key={ct.slug} onClick={() => switchCountry(ct.slug)} className="gap-2">
                <CountryFlag flag={ct.flag} code={ct.code} slug={ct.slug} /> {ct.name}
                {ct.slug === c ? <span className="ml-auto text-[10px] font-bold text-primary">HERE</span> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* search */}
        <div ref={boxRef} className="relative min-w-0 flex-1">
          <form onSubmit={submitSearch}>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onFocus={() => q.trim() && setOpen(true)}
              onKeyDown={(event) => {
                if (!open || !suggestions.length) return;
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActiveSuggestion((current) => (current + 1) % suggestions.length);
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActiveSuggestion((current) => current <= 0 ? suggestions.length - 1 : current - 1);
                } else if (event.key === "Enter" && activeSuggestion >= 0) {
                  event.preventDefault();
                  chooseSuggestion(suggestions[activeSuggestion]);
                } else if (event.key === "Escape") {
                  setOpen(false);
                  setActiveSuggestion(-1);
                }
              }}
              placeholder={t("nav.searchPlaceholder").replace("…", ` ${activeCountry.code}…`)}
              className="h-9 rounded-full border-muted bg-card pl-8 text-sm"
              aria-label="Search products"
              role="combobox"
              aria-expanded={open}
              aria-controls="header-search-results"
              aria-activedescendant={activeSuggestion >= 0 ? `header-search-${suggestions[activeSuggestion]?.slug}` : undefined}
            />
          </form>
          {open ? (
            <div className="absolute left-0 right-0 top-11 z-50 overflow-hidden rounded-xl border bg-popover shadow-lg">
              {loading ? (
                <div className="p-3 text-xs text-muted-foreground">Searching…</div>
              ) : suggestions.length ? (
                <ul id="header-search-results" role="listbox" className="max-h-96 overflow-y-auto py-1">
                  {suggestions.map((s, index) => (
                    <li key={s.slug} id={`header-search-${s.slug}`} role="option" aria-selected={index === activeSuggestion}>
                      <Link
                        href={`/${c}/marketplace/products/${s.slug}`}
                        onClick={() => setOpen(false)}
                        onMouseEnter={() => setActiveSuggestion(index)}
                        className={cn("flex items-center gap-2.5 px-3 py-2 hover:bg-accent", index === activeSuggestion && "bg-accent")}
                      >
                        <ProductImage src={s.imageUrl} alt={s.name} emoji={s.emoji} size="xs" className="rounded-md" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{s.name}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {s.categoryName} · {s.unit}
                          </span>
                        </span>
                        {s.bestPrice != null ? (
                          <span className="text-sm font-bold tabular-nums">
                            {fmtMoney(s.bestPrice, { currencySymbol: activeCountry.currencySymbol ?? "৳" })}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="p-3 text-xs text-muted-foreground">
                  No matches — press Enter to search all products.
                </div>
              )}
            </div>
          ) : null}
        </div>

        <nav
          className="relative hidden items-center gap-0.5 rounded-full border bg-card/70 p-1 shadow-sm lg:flex"
          aria-label="Main"
          onMouseEnter={cancelMegaClose}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              closeMegaSoon();
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setMegaPanel(null);
              setNavReveal(null);
              (event.target as HTMLElement).blur();
            }
          }}
        >
          {nav.map((n) => {
            const active = isActive(n.activePath);
            const expanded = active || navReveal === n.href;
            return (
              <div
                key={n.href}
                className="relative"
                onMouseEnter={() => { cancelMegaClose(); setNavReveal(n.href); if (n.panel) openMegaNow(n.panel); else setMegaPanel(null); }}
                onMouseLeave={closeMegaSoon}
                onFocus={() => { cancelMegaClose(); setNavReveal(n.href); if (n.panel) openMegaNow(n.panel); else setMegaPanel(null); }}
              >
                <Link
                  href={n.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={n.label}
                  title={n.label}
                  aria-expanded={n.panel ? megaPanel === n.panel : undefined}
                  aria-haspopup={n.panel ? "true" : undefined}
                  className={cn(
                    "flex min-h-9 items-center justify-center overflow-hidden rounded-full px-2.5 text-[12px] font-semibold outline-none transition-[color,background-color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring",
                    (active || megaPanel === n.panel) ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  <n.icon className="size-3.5 shrink-0" />
                  <span aria-hidden={!expanded} className={cn("overflow-hidden whitespace-nowrap transition-[max-width,margin,opacity]", expanded ? "ml-1.5 max-w-28 opacity-100" : "ml-0 max-w-0 opacity-0")}>{n.label}</span>
                  {n.panel && expanded ? <ChevronDown className={cn("ml-1 size-3 shrink-0 transition-transform", megaPanel === n.panel && "rotate-180")} /> : null}
                </Link>
                {n.panel && megaPanel === n.panel ? (
                  <div
                    className={cn(
                      "fixed left-1/2 top-14 z-50 -translate-x-1/2 pt-2",
                      n.panel === "marketplace" ? "w-[min(92vw,920px)]" : n.panel === "activity" ? "w-[min(90vw,780px)]" : n.panel === "trends" ? "w-[min(90vw,720px)]" : "w-[min(90vw,680px)]",
                    )}
                    onMouseEnter={() => { setNavReveal(n.href); openMegaNow(n.panel!); }}
                    onMouseLeave={closeMegaSoon}
                  >
                    <div role="region" aria-label={`${n.label} preview`} className="overflow-hidden rounded-2xl border bg-popover/98 shadow-2xl ring-1 ring-black/5 backdrop-blur-xl">
                      {panelBody(n.panel)}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>

        {/* language switcher */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="hidden size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground lg:flex"
              aria-label={t("nav.language")}
              title={t("nav.language")}
            >
              <Globe className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
            <DropdownMenuLabel className="text-xs">{t("nav.language")}</DropdownMenuLabel>
            {LANGS.map((l) => (
              <DropdownMenuItem key={l.code} onClick={() => switchLang(l.code)} className="gap-2">
                <span>{l.flag}</span> {l.label}
                {l.code === lang ? <span className="ml-auto text-[10px] font-bold text-primary">✓</span> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* cart */}
        <Link
          href={`/${c}/cart`}
          aria-label={`Cart (${cartItems.length} items)`}
          title="Cart — country level, no account needed"
          className="relative hidden size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground lg:flex"
        >
          <ShoppingCart className="size-4" />
          {cartItems.length > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">
              {cartItems.length > 9 ? "9+" : cartItems.length}
            </span>
          ) : null}
        </Link>

        {/* notifications */}
        <div className="hidden lg:block">{user ? <NotificationsBell /> : null}</div>

        {/* theme */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="hidden size-9 rounded-full lg:inline-flex" aria-label="Choose theme">
              <Monitor className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-36">
            <DropdownMenuLabel className="text-xs">Theme</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => setTheme("light")}><Moon className="mr-2 size-3.5" /> Light</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTheme("dark")}><Sun className="mr-2 size-3.5" /> Dark</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTheme("system")}><Monitor className="mr-2 size-3.5" /> System</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* user */}
        {user ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="relative hidden size-9 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary lg:flex"
                aria-label="Account menu"
              >
                {activeActor?.emoji ?? user.name.slice(0, 1).toUpperCase() ?? "🙂"}
                {roles.length > 1 ? (
                  <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-[8px] font-bold text-primary-foreground">
                    {roles.length}
                  </span>
                ) : null}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="text-xs">
                <span className="block truncate font-semibold">{activeActor?.name ?? user.name}</span>
                <span className="block truncate text-[10px] font-normal text-muted-foreground">Acting as {activeActor?.type === "SHOP" ? "shop" : activeActor?.type === "PROVIDER" ? "provider" : "yourself"}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {has("ADMIN") ? <RoleChip label="Admin" /> : null}
                  {has("SHOP_OWNER") ? <RoleChip label="Shop owner" /> : null}
                  {has("PROVIDER") ? <RoleChip label="Provider" /> : null}
                  {has("PRODUCER") ? <RoleChip label="Producer" /> : null}
                  {!has("ADMIN") && !has("SHOP_OWNER") && !has("PROVIDER") && !has("PRODUCER") ? <RoleChip label="Shopper" /> : null}
                </span>
              </DropdownMenuLabel>
              {activityActors.length > 1 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[10px] uppercase tracking-wide text-muted-foreground">Switch profile</DropdownMenuLabel>
                  {activityActors.map((actor) => (
                    <DropdownMenuItem key={activityActorKey(actor)} onSelect={() => selectSocialIdentity(c, actor)} className="gap-2">
                      <span className="flex size-7 items-center justify-center rounded-full bg-muted text-sm" aria-hidden>{actor.emoji}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold">{actor.name}</span>
                        <span className="block text-[10px] capitalize text-muted-foreground">{actor.type.toLowerCase()}{actor.countrySlug ? ` · ${actor.countrySlug.toUpperCase()}` : ""}</span>
                      </span>
                      {activeActor && activityActorKey(activeActor) === activityActorKey(actor) ? <Check className="size-3.5 text-primary" aria-label="Selected" /> : null}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuItem asChild>
                <Link href="/me/activity" className="gap-2"><User className="size-3.5" /> Dashboard</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/me/tools/budget" className="gap-2"><Calculator className="size-3.5" /> {t("nav.smartTools")}</Link>
              </DropdownMenuItem>
              {has("SHOP_OWNER") || has("PROVIDER") || has("PRODUCER") ? (
                <DropdownMenuItem asChild>
                  <Link href="/me/dashboard" className="gap-2"><LayoutDashboard className="size-3.5" /> {t("nav.shopDashboard")}</Link>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem asChild>
                <button type="button" onClick={() => openUiModal("support", { page: pathname })} className="flex w-full items-center gap-2"><LifeBuoy className="size-3.5" /> {t("nav.support")}</button>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <button type="button" onClick={() => openUiModal("feedback", { page: pathname })} className="flex w-full items-center gap-2"><Megaphone className="size-3.5" /> {t("nav.feedback")}</button>
              </DropdownMenuItem>
              {has("ADMIN") ? (
                <DropdownMenuItem asChild>
                  <Link href="/admin" className="gap-2"><LayoutDashboard className="size-3.5" /> {t("nav.admin")}</Link>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={logout} className="gap-2">
                <LogOut className="size-3.5" /> {t("nav.signout")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="hidden rounded-full text-[13px] lg:inline-flex"
            onClick={() => openAuth({ mode: "login" })}
          >
            <LogIn className="mr-1 size-3.5" /> {t("nav.signin")}
          </Button>
        )}

        {/* mobile menu */}
        <Sheet open={menuOpen} onOpenChange={(nextOpen) => { setMenuOpen(nextOpen); if (nextOpen) void loadMega(); }}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="size-9 rounded-full lg:hidden" aria-label="Menu">
              {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-72 p-4 overflow-y-auto">
            <SheetTitle className="text-sm font-semibold">Browse</SheetTitle>
            <nav className="mt-3 flex flex-col gap-1" aria-label="Mobile">
              {nav.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
                >
                  <n.icon className="size-4 text-muted-foreground" /> {n.label}
                </Link>
              ))}
              <Link
                href={user ? "/me/tools/budget" : "/login?next=%2Fme%2Ftools%2Fbudget"}
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
              >
                <Calculator className="size-4 text-muted-foreground" /> {t("nav.smartTools")}
              </Link>
            </nav>

            {/* category directory (mega tree, mobile version) */}
            {megaData ? (
              <div className="mt-4 border-t pt-3">
                <p className="mb-1 flex items-center gap-1.5 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <LayoutGrid className="size-3" /> Categories
                </p>
                <div className="flex flex-col gap-0.5">
                  {megaData.tree.map((cat) => (
                    <details key={cat.slug} className="group rounded-lg px-1">
                      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-2 py-2 text-[13px] font-semibold hover:bg-accent">
                        <span aria-hidden>{cat.emoji}</span>
                        <span className="min-w-0 flex-1 truncate">{cat.name}</span>
                        <span className="rounded-full bg-muted px-1.5 text-[10px] font-semibold tabular-nums text-muted-foreground">{cat.count}</span>
                        <ChevronDown className="size-3.5 text-muted-foreground transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="flex flex-wrap gap-x-2 gap-y-1 pb-2 pl-7 pr-2">
                        <Link
                          href={`/${c}/marketplace/products?category=${cat.slug}`}
                          onClick={() => setMenuOpen(false)}
                          className="text-[12px] font-medium text-primary hover:underline"
                        >
                          All {cat.name}
                        </Link>
                        {cat.subs.map((s) => (
                          <Link
                            key={s.slug}
                            href={`/${c}/marketplace/products?category=${cat.slug}&sub=${s.slug}`}
                            onClick={() => setMenuOpen(false)}
                            className="text-[12px] text-muted-foreground hover:text-foreground hover:underline"
                          >
                            {s.name} <span className="text-[10px] tabular-nums text-muted-foreground/60">{s.count}</span>
                          </Link>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
              </div>
            ) : megaLoading ? <p className="px-3 py-4 text-xs text-muted-foreground" role="status">Loading categories…</p> : null}

            <nav className="mt-3 flex flex-col gap-1 border-t pt-3" aria-label="Mobile account">
              <Link
                href={`/${c}/cart`}
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
              >
                <ShoppingCart className="size-4 text-muted-foreground" />
                {t("nav.cart")} {cartItems.length ? <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">{cartItems.length}</span> : null}
              </Link>
              {user ? (
                <>
                  {activityActors.length > 1 ? (
                    <div className="mb-2 rounded-xl border bg-muted/30 p-2" aria-label="Switch profile">
                      <p className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Acting as</p>
                      {activityActors.map((actor) => {
                        const selected = activeActor && activityActorKey(activeActor) === activityActorKey(actor);
                        return (
                          <button
                            key={activityActorKey(actor)}
                            type="button"
                            onClick={() => selectSocialIdentity(c, actor)}
                            className={cn("flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-xs hover:bg-accent", selected && "bg-accent")}
                          >
                            <span className="flex size-7 items-center justify-center rounded-full bg-background text-sm" aria-hidden>{actor.emoji}</span>
                            <span className="min-w-0 flex-1 truncate font-semibold">{actor.name}</span>
                            {selected ? <Check className="size-3.5 text-primary" aria-label="Selected" /> : null}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  <Link
                    href="/me/activity"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
                  >
                    <User className="size-4 text-muted-foreground" /> {t("nav.myActivity")}
                  </Link>
                  <Link
                    href="/support"
                    onClick={(e) => { e.preventDefault(); setMenuOpen(false); openUiModal("support", { page: pathname }); }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
                  >
                    <LifeBuoy className="size-4 text-muted-foreground" /> {t("nav.support")}
                  </Link>
                  {has("SHOP_OWNER") || has("PROVIDER") || has("PRODUCER") ? (
                    <Link
                      href="/me/dashboard"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
                    >
                      <LayoutDashboard className="size-4 text-muted-foreground" /> {t("nav.shopDashboard")}
                    </Link>
                  ) : null}
                  {has("ADMIN") ? (
                    <Link
                      href="/admin"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
                    >
                      <LayoutDashboard className="size-4 text-muted-foreground" /> {t("nav.admin")}
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); void logout(); }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium hover:bg-accent"
                  >
                    <LogOut className="size-4 text-muted-foreground" /> {t("nav.signout")}
                  </button>
                </>
              ) : (
                <button
                  onClick={() => { setMenuOpen(false); openAuth({ mode: "login" }); }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
                >
                  <LogIn className="size-4 text-muted-foreground" /> {t("nav.signin")}
                </button>
              )}
              {!user ? (
                <button
                  onClick={() => { setMenuOpen(false); openAuth({ mode: "register" }); }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
                >
                  <UserRoundPlus className="size-4 text-muted-foreground" /> Create account
                </button>
              ) : null}
            </nav>
            <div className="mt-6 border-t pt-4">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t("nav.country")}</p>
              <div className="flex flex-col gap-1">
                {countries.map((ct) => (
                  <button
                    key={ct.slug}
                    onClick={() => {
                      setMenuOpen(false);
                      switchCountry(ct.slug);
                    }}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-accent"
                  >
                    <CountryFlag flag={ct.flag} code={ct.code} slug={ct.slug} /> {ct.name}
                  </button>
                ))}
              </div>
              <p className="mb-2 mt-4 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t("nav.language")}</p>
              <div className="flex flex-col gap-1">
                {LANGS.map((l) => (
                  <button
                    key={l.code}
                    onClick={() => switchLang(l.code)}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium hover:bg-accent",
                      l.code === lang && "bg-accent text-primary"
                    )}
                  >
                    <span>{l.flag}</span> {l.label}
                  </button>
                ))}
              </div>
              <p className="mb-2 mt-4 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Theme</p>
              <div className="grid grid-cols-3 gap-1">
                {([
                  ["light", "Light", Moon],
                  ["dark", "Dark", Sun],
                  ["system", "System", Monitor],
                ] as const).map(([value, label, Icon]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setTheme(value)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-lg px-2 py-2 text-[11px] font-medium hover:bg-accent",
                      theme === value && "bg-accent text-primary",
                    )}
                  >
                    <Icon className="size-4" /> {label}
                  </button>
                ))}
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>

    </header>
  );
}

function RoleChip({ label }: { label: string }) {
  return (
    <span className="rounded bg-sky-100 px-1 py-0.5 text-[9px] font-bold uppercase text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
      {label}
    </span>
  );
}
