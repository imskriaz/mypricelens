"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Gavel, Loader2, Send, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { fmtMoney, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAuthModal } from "./auth-store";
import { OfferChat } from "./offer-chat";
import type { Offer } from "./exchange-view";

// Offer detail — full bid list, bid form (account required) and producer
// accept/close actions. Guests hitting the forms get the passwordless modal.
export function OfferDetailClient({
  offer,
  countrySlug,
  currencySymbol,
  signedIn,
  viewerId,
}: {
  offer: Offer;
  countrySlug: string;
  currencySymbol: string;
  signedIn: boolean;
  viewerId: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { openAuth } = useAuthModal();
  const [price, setPrice] = useState(String(Math.round(offer.askingPrice * 1.02)));
  const [qty, setQty] = useState(String(Math.min(Math.round(offer.quantity / 4) || 1, offer.quantity)));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<{ id: string; status: string; note: string | null } | null>(null);
  const [orderBusy, setOrderBusy] = useState(false);
  const c = { currencySymbol };

  const isProducer = viewerId === offer.producer.id;
  const myBidIn = offer.bids.some((b) => b.isMine);
  const open = offer.status === "OPEN";

  useEffect(() => {
    if (!signedIn || !offer.status.includes("MATCHED")) return;
    fetch("/api/exchange/order").then((r) => r.ok ? r.json() : null).then((json) => {
      const found = json?.orders?.find((o: { offerId: string }) => o.offerId === offer.id);
      if (found) setOrder({ id: found.id, status: found.status, note: found.note });
    }).catch(() => {});
  }, [offer.id, offer.status, signedIn]);

  const updateOrder = async (status: string) => {
    if (!order) return;
    setOrderBusy(true);
    try {
      const res = await fetch("/api/exchange/order", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId: order.id, status }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not update order");
      setOrder(json.order);
      toast({ title: `Order marked ${status.toLowerCase()}` });
    } catch (err) { toast({ title: "Could not update order", description: (err as Error).message, variant: "destructive" }); }
    finally { setOrderBusy(false); }
  };

  const placeBid = async (e: React.FormEvent) => {
    e.preventDefault();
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
    setBusy(true);
    try {
      const res = await fetch("/api/exchange/bid", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ offerId: offer.id, price: p, quantity: q, message: msg.trim() || undefined }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      toast({ title: "Bid placed", description: `${fmtMoney(p, c)} per unit — the producer can accept or keep it open.` });
      setMsg("");
      router.refresh();
    } catch (err) {
      toast({ title: "Could not bid", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const acceptBid = async (bidId: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/exchange/action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "acceptBid", bidId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      toast({ title: "Bid accepted — offer matched", description: "The buyer was notified. Other bids were marked lost." });
      router.refresh();
    } catch (err) {
      toast({ title: "Could not accept", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const closeOffer = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/exchange/action", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "closeOffer", offerId: offer.id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      toast({ title: "Offer closed" });
      router.push(`/${countrySlug}/marketplace/offers`);
    } catch (err) {
      toast({ title: "Could not close", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          <Gavel className="size-4 text-primary" /> Bids
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{offer.bidCount}</span>
        </h2>
        <span className="flex items-center gap-2">
          {offer.bestBid != null ? (
            <span className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex">
              best so far <span className="font-bold text-emerald-600 dark:text-emerald-400">{fmtMoney(offer.bestBid, c)}</span>/{offer.unit}
            </span>
          ) : null}
          <OfferChat offerId={offer.id} offerStatus={offer.status} producerId={offer.producer.id} producerName={offer.producer.name} signedIn={signedIn} viewerId={viewerId} />
        </span>
      </div>

      {/* bid list — every bid, full detail */}
      {offer.bids.length ? (
        <ul className="space-y-1.5">
          {offer.bids.map((b) => (
            <li
              key={b.id}
              className={cn(
                "rounded-xl border p-3",
                b.isMine && "border-primary/50 bg-primary/5",
                b.status === "WON" && "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900 dark:bg-emerald-950/20"
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="text-[13px] font-semibold">
                    {b.bidderName}
                    {b.isMine ? <span className="ml-1 text-primary">(you)</span> : null}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {b.quantity.toLocaleString()} {offer.unit} · {timeAgo(b.createdAt)}
                  </span>
                  {b.status === "WON" ? (
                    <span className="flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <CheckCircle2 className="size-2.5" /> won
                    </span>
                  ) : b.status === "LOST" ? (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[9px] font-bold uppercase text-muted-foreground">lost</span>
                  ) : null}
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-[13px] font-bold tabular-nums">{fmtMoney(b.price, c)}</span>
                  <span className="text-[10px] text-muted-foreground">/{offer.unit}</span>
                  {isProducer && open && b.status === "PLACED" ? (
                    <Button size="sm" className="h-7 rounded-full px-2.5 text-[11px]" disabled={busy} onClick={() => acceptBid(b.id)}>
                      Accept
                    </Button>
                  ) : null}
                </span>
              </div>
              {b.message ? <p className="mt-1 text-[11px] italic text-muted-foreground">“{b.message}”</p> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          No bids yet — the first one sets the bar.
        </p>
      )}

      {/* bid form — account required */}
      {open && !isProducer ? (
        signedIn ? (
          myBidIn ? (
            <p className="flex items-center gap-2 rounded-xl bg-primary/5 px-3 py-2.5 text-xs font-semibold text-primary">
              <Gavel className="size-3.5" /> Your bid is in — the producer can accept or keep it open.
            </p>
          ) : (
            <form onSubmit={placeBid} className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm">
              <h3 className="text-sm font-bold uppercase tracking-wide">Place your bid</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="od-price">Your bid ({currencySymbol}/{offer.unit}) *</Label>
                  <Input id="od-price" type="number" min="1" step="0.5" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="od-qty">Quantity ({offer.unit}) *</Label>
                  <Input id="od-qty" type="number" min="1" max={offer.quantity} value={qty} onChange={(e) => setQty(e.target.value)} required />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="od-msg">Message to the producer (optional)</Label>
                <Textarea id="od-msg" rows={2} placeholder="e.g. can pick up tomorrow, delivery to Dhaka?" value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={300} />
              </div>
              <Button type="submit" disabled={busy} className="w-full rounded-full">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Submit bid
              </Button>
            </form>
          )
        ) : (
          <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-dashed p-6 text-center">
            <KeyRound className="size-6 text-primary" />
            <p className="text-sm font-medium">Bidding needs an account</p>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              One email code — no password. Sign in (or create an account) and your bid lands instantly.
            </p>
            <div className="flex gap-2">
              <Button size="sm" className="rounded-full" onClick={() => openAuth({ mode: "login", intent: "to place your bid" })}>
                Sign in
              </Button>
              <Button size="sm" variant="outline" className="rounded-full" onClick={() => openAuth({ mode: "register", intent: "to place your bid" })}>
                Create account
              </Button>
            </div>
          </div>
        )
      ) : null}

      {order ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900 dark:bg-emerald-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">Fulfillment: {order.status.replace("_", " ")}</p>
            <span className="flex gap-1.5">
              {order.status === "MATCHED" ? <Button type="button" size="sm" className="h-7 rounded-full text-[10px]" disabled={orderBusy} onClick={() => updateOrder("IN_PROGRESS")}>Start coordination</Button> : null}
              {order.status === "IN_PROGRESS" ? <Button type="button" size="sm" className="h-7 rounded-full text-[10px]" disabled={orderBusy} onClick={() => updateOrder("READY")}>Mark ready</Button> : null}
              {order.status === "READY" ? <Button type="button" size="sm" className="h-7 rounded-full text-[10px]" disabled={orderBusy} onClick={() => updateOrder("COMPLETED")}>Complete</Button> : null}
              {!["COMPLETED", "CANCELLED"].includes(order.status) ? <Button type="button" size="sm" variant="outline" className="h-7 rounded-full text-[10px]" disabled={orderBusy} onClick={() => updateOrder("CANCELLED")}>Cancel</Button> : null}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-emerald-700/90 dark:text-emerald-300/90">Both sides can advance this status; each update creates a notification.</p>
        </div>
      ) : null}

      {/* producer actions */}
      {isProducer && open ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/20">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
            You listed this supply — accept the bid you like, or close the offer.
          </p>
          <Button size="sm" variant="outline" className="rounded-full" disabled={busy} onClick={closeOffer}>
            Close offer
          </Button>
        </div>
      ) : null}
    </section>
  );
}
