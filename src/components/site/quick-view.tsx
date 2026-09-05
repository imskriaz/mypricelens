"use client";

import { useState } from "react";
import Link from "next/link";
import { Eye, ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { fmtMoney } from "@/lib/format";
import { DeltaBadge, ShopDot, SourceBadge } from "./shared";
import { ProductImage } from "./product-image";
import { AddToCartButton } from "./cart";

type Detail = {
  product: { name: string; unit: string; emoji: string; imageUrl: string | null; categoryName: string; brand: string | null; note: string | null };
  bestPrice: number | null;
  bestShop: { name: string; color: string } | null;
  low30: number | null;
  high30: number | null;
  dayPct: number | null;
  weekPct: number | null;
  providerCount: number;
  providers: { shop: { name: string; color: string }; price: number; inStock: boolean; day: string }[];
  consensus: { price: number; count: number; reporters: number } | null;
  consensusWindow: number;
  reportCount: number;
  metrics?: { views: number; linkOpens: number } | null;
  watchers?: number;
  isWatched?: boolean;
  slug?: string;
  productId?: string;
};

export function QuickViewButton({
  country,
  slug,
  name,
}: {
  country: { slug: string; currencySymbol: string };
  slug: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setDetail(null);
    try {
      const res = await fetch(`/api/country/${country.slug}/product/${slug}`);
      const json = await res.json();
      setDetail(json.product ?? null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (v) load(); }}>
      <DialogTrigger asChild>
        <button
          className="flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label={`Quick view ${name}`}
          title="Quick view"
        >
          <Eye className="size-4" />
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 pr-6 text-left">
            <ProductImage src={detail?.product.imageUrl} alt={detail?.product.name ?? name} emoji={detail?.product.emoji ?? "📦"} size="sm" />
            <span className="min-w-0">
              <span className="block truncate text-sm">{detail?.product.name ?? name}</span>
              <span className="block text-[11px] font-normal text-muted-foreground">
                {detail ? `${detail.product.brand ? detail.product.brand + " · " : ""}${detail.product.unit} · ${detail.product.categoryName}` : "…"}
              </span>
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">Quick price overview</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex h-40 items-center justify-center"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>
        ) : detail ? (
          <div className="space-y-3">
            {detail.product.note ? (
              <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {detail.product.note}
              </p>
            ) : null}

            <div className="rounded-xl border p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Best provider price <SourceBadge kind="PROVIDER" />
                </span>
                <DeltaBadge pct={detail.dayPct} currency={country} />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold tabular-nums">
                  {detail.bestPrice != null ? fmtMoney(detail.bestPrice, country) : "—"}
                </span>
                {detail.bestShop ? (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <ShopDot color={detail.bestShop.color} /> {detail.bestShop.name}
                  </span>
                ) : null}
              </div>
              {detail.low30 != null ? (
                <div className="mt-1 text-[11px] text-muted-foreground">
                  30-day range: {fmtMoney(detail.low30, country)} – {fmtMoney(detail.high30, country)}
                  {detail.weekPct != null ? ` · 7d ${detail.weekPct > 0 ? "+" : ""}${detail.weekPct.toFixed(1)}%` : ""}
                </div>
              ) : null}
            </div>

            {detail.providers.length ? (
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Current published provider prices
                </p>
                <ul className="space-y-1">
                  {detail.providers.map((p) => (
                    <li key={p.shop.name} className="flex items-center justify-between rounded-lg bg-muted/40 px-2.5 py-1.5 text-sm">
                      <span className="flex items-center gap-1.5">
                        <ShopDot color={p.shop.color} /> {p.shop.name}
                      </span>
                      <span className="flex items-center gap-1.5 font-semibold tabular-nums">
                        {fmtMoney(p.price, country)}
                        {!p.inStock ? <span className="text-[9px] font-bold uppercase text-rose-500">oos</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="rounded-lg bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">
                No provider carries this yet — community reports are the signal.
              </p>
            )}

            <div className={`rounded-xl border p-3 ${detail.consensus ? "border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30" : ""}`}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Community consensus <SourceBadge kind="COMMUNITY" />
                </span>
              </div>
              {detail.consensus ? (
                <>
                  <div className="mt-1 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
                    {fmtMoney(detail.consensus.price, country)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    most frequent of {detail.reportCount} reports · {detail.consensus.reporters} reporters · last {detail.consensusWindow} days
                  </div>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">No community reports yet — be the first on the product page.</p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <AddToCartButton
                country={country.slug}
                item={{ slug, name: detail.product.name, emoji: detail.product.emoji, unit: detail.product.unit }}
                withLabel
              />
              {detail.metrics && detail.metrics.views > 0 ? (
                <span className="flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
                  <Eye className="size-3" /> {detail.metrics.views >= 1000 ? `${(detail.metrics.views / 1000).toFixed(1)}k` : detail.metrics.views} views
                </span>
              ) : null}
            </div>

            <Button asChild className="w-full">
              <Link href={`/${country.slug}/marketplace/products/${slug}`}>
                Full product page — history, charts & report price <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        ) : (
          <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">Loading…</div>
        )}
      </DialogContent>
    </Dialog>
  );
}
