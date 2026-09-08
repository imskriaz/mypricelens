"use client";

// AdSlot — renders an active sponsored placement when one exists. Empty
// placements stay collapsed so public pages keep their content rhythm without
// showing a placeholder or an extra "advertise here" band.
import { useEffect, useState } from "react";
import { Megaphone, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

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

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    fetch(`/api/ads?placement=${encodeURIComponent(placement)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!alive) return;
        setAd(json?.ad ?? null);
        setLoaded(true);
      })
      .catch(() => alive && !controller.signal.aborted && setLoaded(true));
    return () => {
      alive = false;
      controller.abort();
    };
  }, [placement]);

  // Keep empty/loading placements out of the document. This avoids layout
  // shifts and removes the empty ad-space treatment from every page.
  if (!loaded) return null;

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

  return null;
}
