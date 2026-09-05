"use client";

// AdSlot — renders one ad placement. When an ACTIVE ad exists it shows the
// sponsored card (clicks go through /api/ads/click for counting + redirect);
// otherwise a subtle "Advertise here" placeholder opens the contact modal.
import { useEffect, useState } from "react";
import { Megaphone, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUiModal } from "./modal-store";

type Ad = {
  id: string;
  title: string;
  body: string | null;
  ctaLabel: string;
  link: string;
  impressions: number;
  clicks: number;
};

export function AdSlot({
  placement,
  variant = "banner",
  className,
}: {
  placement: string;
  variant?: "banner" | "card" | "aside";
  className?: string;
}) {
  const [ad, setAd] = useState<Ad | null>(null);
  const [loaded, setLoaded] = useState(false);
  const { openUiModal } = useUiModal();

  useEffect(() => {
    let alive = true;
    fetch(`/api/ads?placement=${encodeURIComponent(placement)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!alive) return;
        setAd(json?.ad ?? null);
        setLoaded(true);
      })
      .catch(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [placement]);

  if (!loaded) return <div data-ad-placement={placement} aria-label="Loading sponsored space" className="h-20 rounded-xl border bg-muted/30" />;

  if (ad) {
    return (
      <div
        data-ad-placement={placement}
        className={cn(
          "relative overflow-hidden rounded-xl border bg-card",
          variant === "aside" ? "p-3.5" : "p-4",
          className
        )}
      >
        <span className="absolute right-2.5 top-2.5 rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
          Sponsored
        </span>
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Megaphone className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="pr-14 text-[13px] font-bold leading-snug">{ad.title}</p>
            {ad.body ? (
              <p className={cn("mt-1 text-[11px] leading-relaxed text-muted-foreground", variant === "aside" && "line-clamp-3")}>
                {ad.body}
              </p>
            ) : null}
            <a
              href={`/api/ads/click?id=${ad.id}`}
              target={ad.link.startsWith("http") ? "_blank" : undefined}
              rel="nofollow sponsored noopener"
              className="mt-2 inline-flex items-center gap-1 rounded-full border bg-background px-3 py-1 text-[11px] font-semibold hover:bg-accent"
            >
              {ad.ctaLabel} <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  // empty placement — subtle "advertise here" affordance
  return (
    <button
      data-ad-placement={placement}
      onClick={() => openUiModal("ad-contact", { placement })}
      className={cn(
        "group flex w-full items-center gap-2.5 rounded-xl border border-dashed text-left text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent/50 hover:text-foreground",
        variant === "aside" ? "px-3 py-2.5" : "px-4 py-3",
        className
      )}
      aria-label="Advertise here"
    >
      <Megaphone className="size-4 shrink-0 opacity-60 group-hover:opacity-100" />
      <span className={cn("text-[11px] leading-snug", variant === "aside" && "line-clamp-2")}>
        <span className="font-semibold">Advertise here</span> — your brand where shoppers decide.
      </span>
    </button>
  );
}
