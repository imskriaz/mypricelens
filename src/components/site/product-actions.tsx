"use client";

import { useEffect, useState } from "react";
import { Bell, Heart, Loader2, Target } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useAuthModal } from "./auth-store";

// ---------------------------------------------------------------------------
// Watch (favorite) button — subscribe to price alerts. Signed-in only;
// guests get the global passwordless auth modal (URL stays put).
// While watching, a target-price control lets the user ask for a one-time
// alert when the best price drops to their number (see notifyTargetHit).
// ---------------------------------------------------------------------------
export function WatchButton({
  productId,
  productName,
  initial,
  initialTarget,
  signedIn,
  watchers,
  withLabel = false,
  currencySymbol = "৳",
}: {
  productId: string;
  productName: string;
  initial: boolean;
  initialTarget?: number | null;
  signedIn: boolean;
  watchers?: number;
  withLabel?: boolean;
  currencySymbol?: string;
}) {
  const { toast } = useToast();
  const { openAuth } = useAuthModal();
  const [on, setOn] = useState(initial);
  const [target, setTarget] = useState(initialTarget ?? "");
  const [savedTarget, setSavedTarget] = useState<number | null>(initialTarget ?? null);
  const [busy, setBusy] = useState(false);
  const [showTarget, setShowTarget] = useState(false);

  const toggle = async () => {
    if (!signedIn) {
      openAuth({ mode: "login", intent: `watch ${productName}` });
      toast({
        title: "Sign in to watch prices",
        description: "One email code — no password. We'll alert you when this price moves.",
      });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/favorites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, on: !on }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setOn(Boolean(json.on));
      if (!json.on) {
        setSavedTarget(null);
        setTarget("");
      }
      toast({
        title: json.on ? `Watching ${productName}` : "Stopped watching",
        description: json.on
          ? "We'll notify you when the price moves at any tracked shop — and you can set a target price."
          : "You'll no longer get alerts for this product.",
      });
    } catch (err) {
      toast({ title: "Could not update watch", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const saveTarget = async () => {
    const value = Number(target);
    if (!isFinite(value) || value <= 0) {
      toast({ title: "Enter a target price above zero", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/favorites", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, targetPrice: value }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setSavedTarget(value);
      setShowTarget(false);
      toast({
        title: `Target set — ${currencySymbol}${value}`,
        description: `We'll alert you once when ${productName} can be had for ${currencySymbol}${value} or less, then re-arm if it climbs back up.`,
      });
    } catch (err) {
      toast({ title: "Could not save target", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const clearTarget = async () => {
    setBusy(true);
    try {
      await fetch("/api/favorites", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, targetPrice: null }),
      });
      setSavedTarget(null);
      setTarget("");
      toast({ title: "Target price removed", description: "Move alerts stay on." });
    } catch (err) {
      toast({ title: "Could not remove target", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1.5">
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={on}
        aria-label={on ? `Stop watching ${productName}` : `Watch ${productName} for price alerts`}
        title={on ? "Watching — click to stop alerts" : "Watch for price alerts"}
        className={cn(
          "flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors",
          withLabel && "py-2",
          on
            ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            : "bg-card hover:bg-accent"
        )}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : on ? <Bell className="size-4" /> : <Heart className="size-4" />}
        {withLabel ? (on ? "Watching · alerts on" : "Watch price") : null}
        {watchers && withLabel ? <span className="ml-0.5 font-normal text-muted-foreground">({watchers})</span> : null}
      </button>

      {/* target-price control (visible while watching) */}
      {on && signedIn && withLabel ? (
        savedTarget != null ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowTarget((v) => !v);
            }}
            className="flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
            title="Alert when best price ≤ this — click to change or remove"
          >
            <Target className="size-3" /> {currencySymbol}{savedTarget}
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowTarget((v) => !v);
            }}
            className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-accent"
          >
            <Target className="size-3" /> set target price
          </button>
        )
      ) : null}

      {on && signedIn && withLabel && showTarget ? (
        <div className="flex items-center gap-1.5 rounded-xl border bg-card p-2 pl-3">
          <span className="text-[11px] text-muted-foreground">alert under</span>
          <span className="text-[11px] font-semibold">{currencySymbol}</span>
          <input
            type="number"
            min="1"
            step="0.5"
            inputMode="decimal"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="95"
            aria-label="Target price"
            className="w-20 rounded-md border bg-background px-1.5 py-1 text-[12px] outline-none focus:ring-1 focus:ring-primary"
          />
          <button
            type="button"
            onClick={saveTarget}
            disabled={busy}
            className="rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground"
          >
            {busy ? "…" : "Set"}
          </button>
          {savedTarget != null ? (
            <button
              type="button"
              onClick={clearTarget}
              disabled={busy}
              className="rounded-full border px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-accent"
            >
              remove
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ViewTracker — impression matrix: counts a product page view once per mount.
// ---------------------------------------------------------------------------
export function ViewTracker({ productId }: { productId: string }) {
  useEffect(() => {
    fetch("/api/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "view", productId }),
    }).catch(() => {});
  }, [productId]);
  return null;
}

// ---------------------------------------------------------------------------
// TrackedOutboundLink — counts link opens (outbound clicks to shops).
// ---------------------------------------------------------------------------
export function TrackedOutboundLink({
  href,
  productId,
  children,
  className,
  ariaLabel,
}: {
  href: string;
  productId: string;
  children: React.ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      aria-label={ariaLabel}
      className={className}
      onClick={() => {
        fetch("/api/track", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: "link_open", productId }),
        }).catch(() => {});
      }}
    >
      {children}
    </a>
  );
}
