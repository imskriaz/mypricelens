"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown, ArrowUp, CheckCircle2, Gavel, Handshake, Loader2, Plus, Send, Store, Wheat, TrendingUp, ChevronRight, KeyRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { fmtMoney, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthModal } from "./auth-store";

export type Offer = {
  id: string;
  title: string;
  unit: string;
  quantity: number;
  askingPrice: number;
  note: string | null;
  location: string | null;
  status: string;
  createdAt: string;
  expiresAt: string | null;
  producer: { id: string; name: string };
  product: { slug: string; name: string; emoji: string } | null;
  marketRef: { price: number; shopName: string } | null;
  bids: {
    id: string;
    bidderName: string;
    price: number;
    quantity: number;
    message: string | null;
    status: string;
    createdAt: string;
    isMine: boolean;
  }[];
  bidCount: number;
  bestBid: number | null;
};

// ---------------------------------------------------------------------------
// Producer exchange — compact offer list + quick-bid modal + detail pages.
// Offers & bids need an account: guests get the passwordless modal first.
// ---------------------------------------------------------------------------
export function ExchangeClient({
  countrySlug,
  countryName,
  flag,
  currencySymbol,
  initialOffers,
  signedIn,
  embedded = false,
}: {
  countrySlug: string;
  countryName: string;
  flag: string;
  currencySymbol: string;
  initialOffers: Offer[];
  signedIn: boolean;
  embedded?: boolean; // inside the Market tabs — no page header
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { openAuth } = useAuthModal();
  const [offers, setOffers] = useState<Offer[]>(initialOffers);
  const [listOpen, setListOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bidTarget, setBidTarget] = useState<Offer | null>(null);

  const openOffers = offers.filter((o) => o.status === "OPEN");
  const matchedOffers = offers.filter((o) => o.status === "MATCHED");

  const reload = async () => {
    const res = await fetch(`/api/exchange?country=${countrySlug}`);
    const json = await res.json();
    setOffers(json.offers ?? []);
    router.refresh();
  };

  const placeBid = async (offerId: string, price: number, quantity: number, message?: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/exchange/bid", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ offerId, price, quantity, message }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      toast({ title: "Bid placed", description: `${fmtMoney(price, { currencySymbol })} per unit — the producer can accept or keep it open.` });
      setBidTarget(null);
      await reload();
    } catch (err) {
      toast({ title: "Could not bid", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const requireAccount = (intent: string, mode: "login" | "register" = "login") => {
    openAuth({ mode, intent });
  };

  return (
    <div className="space-y-5">
      {/* header (hidden when embedded in the Market tabs) */}
      {embedded ? null : (
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-xl">
            <Wheat className="size-5 text-amber-600" /> {flag} Producer exchange
          </h1>
          <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Producers list what they grow or make at an asking price — shops and buyers bid.
            Retail best prices sit next to every offer so everyone sees the spread.
          </p>
        </div>
        <Button
          size="sm"
          className="rounded-full"
          onClick={() => (signedIn ? setListOpen(true) : requireAccount("to list supply", "register"))}
        >
          <Plus className="mr-1 size-3.5" /> List supply
        </Button>
      </div>
      )}

      {/* how it works strip — so main-site users immediately understand */}
      <div className="grid gap-2 sm:grid-cols-3">
        {[
          { icon: <Wheat className="size-4 text-amber-600" />, title: "1 · Producer lists", body: "Quantity, unit, asking price — with current retail price for context." },
          { icon: <Gavel className="size-4 text-primary" />, title: "2 · Buyers bid", body: "Shop owners and buyers compete per unit. Bids are public in aggregate." },
          { icon: <Handshake className="size-4 text-emerald-600" />, title: "3 · Producer accepts", body: "Best bid wins the lot; both sides get notified and coordinate directly." },
        ].map((s) => (
          <div key={s.title} className="flex gap-2.5 rounded-xl border bg-card p-3">
            <span className="mt-0.5 shrink-0">{s.icon}</span>
            <span>
              <span className="block text-[13px] font-semibold">{s.title}</span>
              <span className="block text-[11px] leading-relaxed text-muted-foreground">{s.body}</span>
            </span>
          </div>
        ))}
      </div>

      {/* open offers — compact rows */}
      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          Open supply <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{openOffers.length}</span>
        </h2>
        {openOffers.length ? (
          <ul className="overflow-hidden rounded-xl border">
            {openOffers.map((o) => (
              <OfferRow
                key={o.id}
                offer={o}
                countrySlug={countrySlug}
                currencySymbol={currencySymbol}
                signedIn={signedIn}
                onBid={() => setBidTarget(o)}
                requireAccount={requireAccount}
              />
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            No open supply offers in {countryName} right now. Producers — list the first one!
          </p>
        )}
      </section>

      {/* matched offers — compact */}
      {matchedOffers.length ? (
        <section>
          <h2 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
            Recently matched <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{matchedOffers.length}</span>
          </h2>
          <ul className="overflow-hidden rounded-xl border">
            {matchedOffers.slice(0, 4).map((o) => (
              <OfferRow
                key={o.id}
                offer={o}
                countrySlug={countrySlug}
                currencySymbol={currencySymbol}
                signedIn={signedIn}
                matched
              />
            ))}
          </ul>
        </section>
      ) : null}

      {/* quick-bid modal — quick action from the list (account required) */}
      <QuickBidModal
        offer={bidTarget}
        countrySlug={countrySlug}
        currencySymbol={currencySymbol}
        busy={busy}
        onClose={() => setBidTarget(null)}
        onPlace={placeBid}
      />

      {/* list supply dialog (producers — account required) */}
      <ListSupplyDialog
        open={listOpen}
        setOpen={setListOpen}
        countrySlug={countrySlug}
        countryName={countryName}
        currencySymbol={currencySymbol}
        signedIn={signedIn}
        onCreated={reload}
        requireAccount={requireAccount}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compact offer row — everything on one line: product, price, bids, actions
// ---------------------------------------------------------------------------
export function OfferRow({
  offer,
  countrySlug,
  currencySymbol,
  signedIn,
  onBid,
  requireAccount,
  matched = false,
}: {
  offer: Offer;
  countrySlug: string;
  currencySymbol: string;
  signedIn: boolean;
  onBid?: () => void;
  requireAccount?: (intent: string, mode?: "login" | "register") => void;
  matched?: boolean;
}) {
  const c = { currencySymbol };
  const detailHref = `/${countrySlug}/market/${offer.id}`;

  return (
    <li className={cn(
      "flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-2.5 last:border-0 hover:bg-accent/40",
      matched && "bg-emerald-50/40 dark:bg-emerald-950/20"
    )}>
      {/* product */}
      <Link href={detailHref} className="flex min-w-0 flex-1 items-center gap-2">
        <span className="text-lg" aria-hidden>{offer.product?.emoji ?? "🌾"}</span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold">{offer.product?.name ?? offer.title}</span>
            {matched ? (
              <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="size-2.5" /> matched
              </span>
            ) : null}
          </span>
          <span className="block truncate text-[11px] text-muted-foreground">
            {offer.quantity.toLocaleString()} {offer.unit} · by {offer.producer.name} · {timeAgo(offer.createdAt)}
            {offer.location ? ` · ${offer.location}` : ""}
          </span>
        </span>
      </Link>

      {/* retail reference (compact) */}
      {offer.marketRef ? (
        <span className="hidden shrink-0 items-center gap-1 text-[11px] text-muted-foreground lg:flex">
          <Store className="size-3" /> retail {fmtMoney(offer.marketRef.price, c)}
          {offer.marketRef.price > offer.askingPrice ? (
            <span className="flex items-center font-semibold text-emerald-600 dark:text-emerald-400">
              <ArrowDown className="size-2.5" /> {(((offer.marketRef.price - offer.askingPrice) / offer.marketRef.price) * 100).toFixed(0)}%
            </span>
          ) : (
            <span className="flex items-center font-semibold text-rose-500"><ArrowUp className="size-2.5" /></span>
          )}
        </span>
      ) : null}

      {/* bids summary */}
      <span className="flex shrink-0 items-center gap-1.5 text-[11px]">
        {offer.bidCount ? (
          <>
            <Gavel className="size-3 text-muted-foreground" />
            <span className="font-semibold tabular-nums">{offer.bidCount}</span>
            {offer.bestBid != null ? (
              <span className="flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                best <TrendingUp className="size-2.5" /> {fmtMoney(offer.bestBid, c)}
              </span>
            ) : null}
          </>
        ) : (
          <span className="text-muted-foreground">no bids yet</span>
        )}
      </span>

      {/* asking price */}
      <span className="shrink-0 text-right">
        <span className="text-[13px] font-bold tabular-nums text-amber-700 dark:text-amber-300">
          {fmtMoney(offer.askingPrice, c)}
        </span>
        <span className="text-[10px] font-medium text-muted-foreground">/{offer.unit}</span>
      </span>

      {/* actions: view + quick bid */}
      <span className="flex shrink-0 items-center gap-1.5">
        {!matched && onBid ? (
          signedIn ? (
            <Button size="sm" variant="outline" className="h-8 rounded-full px-3 text-xs" onClick={onBid}>
              <Gavel className="mr-1 size-3" /> Bid
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="h-8 rounded-full px-3 text-xs"
              onClick={() => requireAccount?.("to place your bid")}
              title="Requires an account — one email code, no password"
            >
              <KeyRound className="mr-1 size-3" /> Bid
            </Button>
          )
        ) : null}
        <Link
          href={detailHref}
          className="flex h-8 items-center gap-0.5 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
        >
          View <ChevronRight className="size-3" />
        </Link>
      </span>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Quick-bid modal — quick action from the compact list
// ---------------------------------------------------------------------------
export function QuickBidModal({
  offer,
  countrySlug,
  currencySymbol,
  busy,
  onClose,
  onPlace,
}: {
  offer: Offer | null;
  countrySlug: string;
  currencySymbol: string;
  busy: boolean;
  onClose: () => void;
  onPlace: (offerId: string, price: number, quantity: number, message?: string) => Promise<void>;
}) {
  const { toast } = useToast();
  const [price, setPrice] = useState("");
  const [qty, setQty] = useState("");
  const [msg, setMsg] = useState("");

  // reset fields whenever a new offer opens
  const key = offer?.id ?? "none";
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    if (offer) {
      setPrice(String(Math.round(offer.askingPrice * 1.02)));
      setQty(String(Math.min(Math.round(offer.quantity / 4) || 1, offer.quantity)));
      setMsg("");
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offer) return;
    const p = Number(price);
    const q = Number(qty);
    if (!p || p <= 0) {
      toast({ title: "Enter a bid price per unit", variant: "destructive" });
      return;
    }
    if (!q || q <= 0 || q > offer.quantity) {
      toast({ title: `Quantity must be 1–${offer.quantity} ${offer.unit}`, variant: "destructive" });
      return;
    }
    await onPlace(offer.id, p, q, msg.trim() || undefined);
  };

  return (
    <Dialog open={!!offer} onOpenChange={(v) => (v ? null : onClose())}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Gavel className="size-4.5 text-primary" /> Quick bid
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            {offer ? (
              <>
                <span className="font-semibold text-foreground">{offer.product?.name ?? offer.title}</span> · asking{" "}
                {fmtMoney(offer.askingPrice, { currencySymbol })}/{offer.unit} · {offer.quantity.toLocaleString()} {offer.unit} available.
                {offer.bestBid != null ? ` Best bid so far: ${fmtMoney(offer.bestBid, { currencySymbol })}.` : " First bid wins attention."}
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="qb-price">Your bid ({currencySymbol}/{offer?.unit ?? "unit"}) *</Label>
              <Input id="qb-price" type="number" min="1" step="0.5" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="qb-qty">Quantity ({offer?.unit ?? "unit"}) *</Label>
              <Input id="qb-qty" type="number" min="1" max={offer?.quantity ?? 1} value={qty} onChange={(e) => setQty(e.target.value)} required />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="qb-msg">Message (optional)</Label>
            <Textarea id="qb-msg" rows={2} placeholder="e.g. can pick up tomorrow, delivery to Dhaka?" value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={300} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Link
              href={offer ? `/${countrySlug}/market/${offer.id}` : "#"}
              className="text-[11px] font-semibold text-primary hover:underline"
              onClick={onClose}
            >
              full detail page →
            </Link>
            <Button type="submit" disabled={busy} className="rounded-full">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Submit bid
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// List-supply dialog (producers)
// ---------------------------------------------------------------------------
function ListSupplyDialog({
  open,
  setOpen,
  countrySlug,
  countryName,
  currencySymbol,
  signedIn,
  onCreated,
  requireAccount,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  countrySlug: string;
  countryName: string;
  currencySymbol: string;
  signedIn: boolean;
  onCreated: () => Promise<void>;
  requireAccount: (intent: string, mode?: "login" | "register") => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: "", unit: "kg", quantity: "", askingPrice: "", note: "", location: "" });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          country: countrySlug,
          title: form.title,
          unit: form.unit,
          quantity: Number(form.quantity),
          askingPrice: Number(form.askingPrice),
          note: form.note || undefined,
          location: form.location || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.needAuth) {
          toast({ title: "Sign in to list supply", description: "One email code — no password." });
          setOpen(false);
          requireAccount("to list your supply", "register");
          return;
        }
        throw new Error(json.error ?? "Failed");
      }
      toast({ title: "Supply listed!", description: "Your offer is live — buyers can bid on it now." });
      setForm({ title: "", unit: "kg", quantity: "", askingPrice: "", note: "", location: "" });
      setOpen(false);
      await onCreated();
    } catch (err) {
      toast({ title: "Could not list", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Wheat className="size-4.5 text-amber-600" /> List your supply
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            What you grow, make or store — with your asking price. Buyers (shops, restaurants, exporters) bid per unit;
            you accept the one you like.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="ls-title">Offer title *</Label>
            <Input id="ls-title" placeholder="e.g. Fresh onion harvest — 3 acres" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={120} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor="ls-qty">Quantity *</Label>
              <Input id="ls-qty" type="number" min="1" placeholder="4000" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ls-unit">Unit</Label>
              <Input id="ls-unit" placeholder="kg" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} maxLength={16} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ls-price">Asking ({currencySymbol}/unit) *</Label>
              <Input id="ls-price" type="number" min="1" step="0.5" placeholder="78" value={form.askingPrice} onChange={(e) => setForm({ ...form, askingPrice: e.target.value })} required />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ls-loc">Location (optional)</Label>
            <Input id="ls-loc" placeholder="e.g. Pabna Sadar" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} maxLength={120} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ls-note">Notes (optional)</Label>
            <Textarea id="ls-note" rows={2} placeholder="Quality, grading, pickup / delivery terms…" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={400} />
          </div>
          <p className="rounded-lg bg-muted/50 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground">
            {countryName} exchange · offers auto-expire after 14 days · you can accept or reject any bid ·
            PriceLens never takes a cut or handles payment.
          </p>
          <Button type="submit" disabled={busy} className="w-full rounded-full">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} List supply offer
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
