"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  Search, Globe, ChevronDown, Menu, X, Sun, Moon, LogIn, LogOut,
  User, TrendingUp, ShoppingCart, LayoutDashboard, Boxes, Wheat, Bell, Check, LifeBuoy, UserRoundPlus,
  LayoutGrid, Flame, ChevronRight, Calculator, Users, Megaphone, Sparkles, Plus, Activity,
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

  const load = async () => {
    try {
      const res = await fetch("/api/notifications");
      const json = await res.json();
      setSignedIn(Boolean(json.signedIn));
      setItems(json.items ?? []);
      setUnread(json.unread ?? 0);
    } catch { /* ignore */ }
  };

  useEffect(() => {
    const t = setTimeout(load, 0);
    const iv = setInterval(load, 60_000);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
    };
  }, []);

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
// Mega menu panels — every nav item gets one: Products (category directory +
// trending rail), Trends (movers + heat), Market (live offers + services),
// Providers (typed tiles + submit CTAs). Compact, informative, one row nav.
// ---------------------------------------------------------------------------
function ProductsPanel({ country, currencySymbol, mega }: { country: string; currencySymbol: string; mega: NonNullable<MegaMenu> }) {
  const c = country;
  return (
    <div className="grid max-h-[min(72vh,540px)] grid-cols-1 overflow-y-auto lg:grid-cols-[1.75fr_1fr]">
      {/* category directory */}
      <div className="grid gap-x-6 gap-y-3.5 p-4 sm:grid-cols-2 xl:grid-cols-3">
        {mega.tree.map((cat) => (
          <div key={cat.slug} className="min-w-0">
            <Link
              href={`/${c}/marketplace/products?category=${cat.slug}`}
              className="group/cat flex items-center gap-1.5 text-[13px] font-bold tracking-tight hover:text-primary"
            >
              <span aria-hidden>{cat.emoji}</span>
              <span className="truncate">{cat.name}</span>
              <span className="ml-auto shrink-0 rounded-full bg-muted px-1.5 py-px text-[10px] font-semibold tabular-nums text-muted-foreground">
                {cat.count}
              </span>
            </Link>
            {cat.subs.length ? (
              <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1">
                {cat.subs.map((s) => (
                  <Link
                    key={s.slug}
                    href={`/${c}/marketplace/products?category=${cat.slug}&sub=${s.slug}`}
                    className="text-[12px] text-muted-foreground transition-colors hover:text-foreground hover:underline"
                    title={`${s.count} products${s.units.length ? ` · sold in ${s.units.slice(0, 3).join(", ")}` : ""}`}
                  >
                    {s.name}
                    <span className="ml-0.5 text-[10px] tabular-nums text-muted-foreground/60">{s.count}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground/80">
                {cat.units.length ? `${cat.units.slice(0, 3).join(" · ")} — ` : ""}see all {cat.count} tracked
              </p>
            )}
          </div>
        ))}
      </div>

      {/* trending rail */}
      <div className="border-t bg-muted/30 p-4 lg:border-l lg:border-t-0">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          <Flame className="size-3.5 text-orange-500" /> Trending now
        </p>
        <ul className="mt-2 space-y-1">
          {mega.trending.map((t) => (
            <li key={t.slug}>
              <Link
                href={`/${c}/marketplace/products/${t.slug}`}
                className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 hover:bg-accent"
              >
                <ProductImage src={t.imageUrl} alt={t.name} emoji={t.emoji} size="xs" className="rounded-md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold leading-tight">{t.name}</span>
                  <span className="block text-[10px] text-muted-foreground">{t.unit}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[12px] font-bold tabular-nums">
                    {t.bestPrice != null ? fmtMoney(t.bestPrice, { currencySymbol }) : "—"}
                  </span>
                  <span className="mt-0.5 block"><DeltaBadge pct={t.dayPct} currency={{ currencySymbol }} /></span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <Link
          href={`/${c}/marketplace/products`}
          className="mt-3 flex items-center justify-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent"
        >
          <LayoutGrid className="size-3" /> Full product directory
          <ChevronRight className="size-3" />
        </Link>
      </div>
    </div>
  );
}

function TrendsPanel({ country, mega, t }: { country: string; mega: NonNullable<MegaMenu>; t: ReturnType<typeof makeT> }) {
  const c = country;
  return (
    <div className="grid max-h-[min(64vh,460px)] grid-cols-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]">
      <div className="p-4">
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
      </div>
      <div className="border-t p-4 sm:border-t-0 sm:border-l">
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
      </div>
      <div className="flex flex-col justify-between gap-3 border-t bg-muted/30 p-4 sm:border-t-0 sm:border-l">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Market index · 7d</p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums">100</span>
            <DeltaBadge pct={mega.trends.marketChange7} currency={{ currencySymbol: "" }} />
          </div>
          <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
            Day 1 = 100 across every tracked staple. Watch the full index &amp; volatility on the Trends page.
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
      </div>
    </div>
  );
}

function MarketPanel({ country, mega, t }: { country: string; mega: NonNullable<MegaMenu>; t: ReturnType<typeof makeT> }) {
  const c = country;
  const { openUiModal } = useUiModal();
  return (
    <div className="grid max-h-[min(64vh,460px)] grid-cols-1 overflow-y-auto sm:grid-cols-[1.5fr_1fr]">
      <div className="p-4">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          <Wheat className="size-3.5 text-primary" /> {t("mega.marketTitle")}
        </p>
        <ul className="mt-2 space-y-1">
          {mega.market.latestOffers.map((o) => (
            <li key={o.id}>
              <Link href={`/${c}/marketplace/offers/${o.id}`} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 hover:bg-accent">
                <span className="text-base" aria-hidden>🌾</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold leading-tight">{o.title}</span>
                  <span className="block text-[10px] text-muted-foreground">
                    {Math.round(o.quantity).toLocaleString()} {o.unit} · {o.bids} bid{o.bids === 1 ? "" : "s"} · {o.producer}
                  </span>
                </span>
                <span className="shrink-0 text-[12px] font-bold tabular-nums">
                  {fmtMoney(o.askingPrice, { currencySymbol: "৳" })}/{o.unit}
                </span>
              </Link>
            </li>
          ))}
          {!mega.market.latestOffers.length ? (
            <li className="px-1.5 py-2 text-[11px] text-muted-foreground">No open supply offers right now.</li>
          ) : null}
        </ul>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Link href={`/${c}/marketplace/offers`} className="flex items-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent">
            <Wheat className="size-3" /> {mega.market.openOffers} {t("mega.offers")}
          </Link>
          <Link href={`/${c}/marketplace/services`} className="flex items-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent">
            <Boxes className="size-3" /> {mega.market.services} {t("mega.services")}
          </Link>
        </div>
      </div>
      <div className="flex flex-col justify-between gap-3 border-t bg-muted/30 p-4 sm:border-t-0 sm:border-l">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border bg-card px-2 py-2.5">
            <p className="text-lg font-bold tabular-nums leading-none">{mega.market.openOffers}</p>
            <p className="mt-1 text-[10px] font-medium text-muted-foreground">open offers</p>
          </div>
          <div className="rounded-lg border bg-card px-2 py-2.5">
            <p className="text-lg font-bold tabular-nums leading-none">{mega.market.bids}</p>
            <p className="mt-1 text-[10px] font-medium text-muted-foreground">live bids</p>
          </div>
          <div className="rounded-lg border bg-card px-2 py-2.5">
            <p className="text-lg font-bold tabular-nums leading-none">{mega.market.producers}</p>
            <p className="mt-1 text-[10px] font-medium text-muted-foreground">producers</p>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <button
            onClick={() => openUiModal("service-submit", {})}
            className="flex items-center justify-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent"
          >
            <Plus className="size-3" /> List a service
          </button>
          <p className="text-center text-[10px] leading-snug text-muted-foreground">
            Producers list supply; transport &amp; cold storage list services — all discoverable in the Market.
          </p>
        </div>
      </div>
    </div>
  );
}

function ProvidersPanel({ country, mega, t }: { country: string; mega: NonNullable<MegaMenu>; t: ReturnType<typeof makeT> }) {
  const c = country;
  const { openUiModal } = useUiModal();
  return (
    <div className="grid max-h-[min(64vh,460px)] grid-cols-1 overflow-y-auto sm:grid-cols-[1.6fr_1fr]">
      <div className="p-4">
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
      </div>
      <div className="flex flex-col justify-between gap-3 border-t bg-muted/30 p-4 sm:border-t-0 sm:border-l">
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
          <Link href={`/${c}/community/shops`} className="flex items-center justify-center gap-1 rounded-full border bg-card px-3 py-1.5 text-[11px] font-semibold hover:bg-accent">
            <Users className="size-3" /> Community
          </Link>
        </div>
      </div>
    </div>
  );
}

export function Header({
  countries,
  activeCountry,
  user,
  siteName,
  maintenance,
  mega,
  lang,
}: {
  countries: CountryLite[];
  activeCountry: CountryLite;
  user: UserLite;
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
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const { theme, setTheme } = useTheme();
  const { items: cartItems } = useCart(activeCountry.slug);

  const c = activeCountry.slug;
  const { openAuth } = useAuthModal();
  const { openUiModal } = useUiModal();

  // mega menu state (desktop): hover + click, closes on navigation.
  // WHICH panel is open — every nav item is a mega trigger now.
  type Panel = "trends" | "marketplace" | "community";
  const [megaPanel, setMegaPanel] = useState<Panel | null>(null);
  const megaTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setMegaPanel(null);
  }, [pathname]);
  useEffect(() => () => {
    if (megaTimer.current) clearTimeout(megaTimer.current);
  }, []);
  const openMegaNow = (panel: Panel) => {
    if (megaTimer.current) clearTimeout(megaTimer.current);
    setMegaPanel(panel);
  };
  const closeMegaSoon = () => {
    if (megaTimer.current) clearTimeout(megaTimer.current);
    megaTimer.current = setTimeout(() => setMegaPanel(null), 160);
  };

  // close the mega panel when clicking anywhere outside the header
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!megaPanel) return;
    const onDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) setMegaPanel(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [megaPanel]);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!q.trim()) {
        setSuggestions([]);
        setOpen(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/search?country=${c}&q=${encodeURIComponent(q)}`);
        const json = await res.json();
        setSuggestions(json.items ?? []);
        setOpen(true);
      } catch {
        setSuggestions([]);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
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
    document.cookie = `pl_lang=${code}; path=/; max-age=${365 * 24 * 3600}`;
    setMenuOpen(false);
    router.refresh();
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.refresh();
  };

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const roles = user?.roles ?? [];
  const has = (r: string) => roles.includes(r);

  const nav: { panel: Panel | null; href: string; activePath: string; label: string; icon: typeof ShoppingCart }[] = [
    { panel: "trends", href: `/${c}/trends/overview`, activePath: `/${c}/trends`, label: t("nav.trends"), icon: TrendingUp },
    { panel: "marketplace", href: `/${c}/marketplace/products`, activePath: `/${c}/marketplace`, label: t("nav.market"), icon: ShoppingCart },
    { panel: "community", href: `/${c}/community/shops`, activePath: `/${c}/community`, label: t("nav.community"), icon: Users },
    { panel: null, href: `/${c}/activity`, activePath: `/${c}/activity`, label: t("nav.activity"), icon: Activity },
  ];

  const panelBody = (panel: Panel) => {
    if (!mega) return null;
    switch (panel) {
      case "trends": return <TrendsPanel country={c} mega={mega} t={t} />;
      case "marketplace": return (
        <div className="max-h-[min(76vh,620px)] overflow-y-auto">
          <ProductsPanel country={c} currencySymbol={activeCountry.currencySymbol ?? "৳"} mega={mega} />
          <div className="border-t"><MarketPanel country={c} mega={mega} t={t} /></div>
        </div>
      );
      case "community": return <ProvidersPanel country={c} mega={mega} t={t} />;
    }
  };

  return (
    <header ref={headerRef} className="sticky top-0 z-50 w-full border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      {maintenance ? (
        <div className="bg-amber-500 text-amber-950 px-4 py-1 text-center text-xs font-medium">
          Maintenance mode — data may be stale. See /admin/config.
        </div>
      ) : null}
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-1 px-3 sm:px-4">
        {/* logo */}
        <Link href={`/${c}`} className="flex items-center gap-2 font-bold tracking-tight">
          <BrandMark className="size-8 shrink-0 drop-shadow-sm" />
          <span className="hidden text-[15px] sm:inline">{siteName}</span>
        </Link>

        {/* country switcher */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex size-9 items-center justify-center gap-1 rounded-full border bg-card text-sm font-medium hover:bg-accent sm:w-auto sm:px-2" aria-label={t("nav.country")} title={t("nav.country")}>
              <span className="text-base leading-none">{activeCountry.flag}</span>
              <span className="hidden xl:inline">{activeCountry.code}</span>
              <ChevronDown className="hidden size-3 text-muted-foreground sm:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-44">
            <DropdownMenuLabel className="text-xs">{t("nav.country")}</DropdownMenuLabel>
            {countries.map((ct) => (
              <DropdownMenuItem key={ct.slug} onClick={() => switchCountry(ct.slug)} className="gap-2">
                <span>{ct.flag}</span> {ct.name}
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
              placeholder={t("nav.searchPlaceholder").replace("…", ` ${activeCountry.code}…`)}
              className="h-9 rounded-full border-muted bg-card pl-8 text-sm"
              aria-label="Search products"
            />
          </form>
          {open ? (
            <div className="absolute left-0 right-0 top-11 z-50 overflow-hidden rounded-xl border bg-popover shadow-lg">
              {loading ? (
                <div className="p-3 text-xs text-muted-foreground">Searching…</div>
              ) : suggestions.length ? (
                <ul className="max-h-96 overflow-y-auto py-1">
                  {suggestions.map((s) => (
                    <li key={s.slug}>
                      <Link
                        href={`/${c}/marketplace/products/${s.slug}`}
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 hover:bg-accent"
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

        <nav className="relative hidden items-center gap-0.5 lg:flex" aria-label="Main">
          {nav.map((n) => n.panel ? (
            <div key={n.href} onMouseEnter={() => mega && openMegaNow(n.panel!)} onMouseLeave={closeMegaSoon}>
              <button
                type="button"
                aria-label={n.label}
                title={n.label}
                aria-expanded={megaPanel === n.panel}
                aria-haspopup="true"
                onClick={() => setMegaPanel(megaPanel === n.panel ? null : n.panel!)}
                className={cn(
                  "flex size-9 items-center justify-center gap-1 rounded-full text-[12px] font-medium hover:bg-accent xl:w-auto xl:px-2.5",
                  (isActive(n.activePath) || megaPanel === n.panel) && "bg-accent text-primary"
                )}
              >
                <n.icon className="size-3.5" />
                <span className="sr-only xl:not-sr-only">{n.label}</span>
                <ChevronDown className={cn("hidden size-3 transition-transform xl:block", megaPanel === n.panel && "rotate-180")} />
              </button>
            </div>
          ) : (
            <Link
              key={n.href}
              href={n.href}
              aria-label={n.label}
              title={n.label}
              className={cn(
                "flex size-9 items-center justify-center gap-1 rounded-full text-[12px] font-medium hover:bg-accent xl:w-auto xl:px-2.5",
                isActive(n.activePath) && "bg-accent text-primary"
              )}
            >
              <n.icon className="size-3.5" />
              <span className="sr-only xl:not-sr-only">{n.label}</span>
            </Link>
          ))}
        </nav>

        {/* language switcher */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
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
          className="relative flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <ShoppingCart className="size-4" />
          {cartItems.length > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">
              {cartItems.length > 9 ? "9+" : cartItems.length}
            </span>
          ) : null}
        </Link>

        {/* notifications */}
        <NotificationsBell />

        {/* theme */}
        <Button
          variant="ghost"
          size="icon"
          className="size-9 rounded-full"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label="Toggle theme"
        >
          {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>

        {/* user */}
        {user ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="relative flex size-9 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary"
                aria-label="Account menu"
              >
                {user.name.slice(0, 1).toUpperCase()}
                {roles.length > 1 ? (
                  <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-1 text-[8px] font-bold text-primary-foreground">
                    {roles.length}
                  </span>
                ) : null}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="text-xs">
                <span className="block truncate font-semibold">{user.name}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {has("ADMIN") ? <RoleChip label="Admin" /> : null}
                  {has("SHOP_OWNER") ? <RoleChip label="Shop owner" /> : null}
                  {has("PRODUCER") ? <RoleChip label="Producer" /> : null}
                  {!has("ADMIN") && !has("SHOP_OWNER") && !has("PRODUCER") ? <RoleChip label="Shopper" /> : null}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuItem asChild>
                <Link href="/me/activity" className="gap-2"><User className="size-3.5" /> Dashboard</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/me/tools/budget" className="gap-2"><Calculator className="size-3.5" /> {t("nav.smartTools")}</Link>
              </DropdownMenuItem>
              {has("SHOP_OWNER") || has("PRODUCER") ? (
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
            className="rounded-full text-[13px]"
            onClick={() => openAuth({ mode: "login" })}
          >
            <LogIn className="mr-1 size-3.5" /> {t("nav.signin")}
          </Button>
        )}

        {/* mobile menu */}
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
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
            {mega ? (
              <div className="mt-4 border-t pt-3">
                <p className="mb-1 flex items-center gap-1.5 px-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <LayoutGrid className="size-3" /> Categories
                </p>
                <div className="flex flex-col gap-0.5">
                  {mega.tree.map((cat) => (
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
            ) : null}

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
                  <Link
                    href="/me/activity"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
                  >
                    <User className="size-4 text-muted-foreground" /> {t("nav.myActivity")}
                  </Link>
                  <Link
                    href="#support"
                    onClick={(e) => { e.preventDefault(); setMenuOpen(false); openUiModal("support", { page: pathname }); }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-accent"
                  >
                    <LifeBuoy className="size-4 text-muted-foreground" /> {t("nav.support")}
                  </Link>
                  {has("SHOP_OWNER") || has("PRODUCER") ? (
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
                    <span>{ct.flag}</span> {ct.name}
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
            </div>
          </SheetContent>
        </Sheet>
      </div>

      {/* mega panel — full-width dropdown anchored to the sticky header */}
      {mega && megaPanel ? (
        <>
          {/* invisible hover bridge so the panel doesn't close on the gap */}
          <div className="absolute inset-x-0 top-full z-40 h-2" onMouseEnter={() => openMegaNow(megaPanel)} onMouseLeave={closeMegaSoon} aria-hidden />
          <div
            className="absolute inset-x-0 top-full z-50 border-b bg-popover shadow-xl"
            onMouseEnter={() => openMegaNow(megaPanel)}
            onMouseLeave={closeMegaSoon}
          >
            <div className="mx-auto max-w-6xl">{panelBody(megaPanel)}</div>
          </div>
        </>
      ) : null}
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
