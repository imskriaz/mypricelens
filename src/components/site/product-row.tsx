import Link from "next/link";
import { Eye, Flame, Users } from "lucide-react";
import type { ProductCard } from "@/lib/market";
import { fmtMoney } from "@/lib/format";
import { DeltaBadge, ShopDot, Sparkline } from "./shared";
import { ProductImage } from "./product-image";
import { QuickViewButton } from "./quick-view";
import { AddToCartButton } from "./cart";

// Compact product-first row. Provider best price is the anchor number;
// community consensus is shown as a clearly separate amber chip.
//   compact — used in narrow columns (related products): no sparkline,
//   no delta column, no quick-view — keeps the row readable when space is tight.
export function ProductRow({
  product,
  country,
  compact = false,
}: {
  product: ProductCard;
  country: { slug: string; currencySymbol: string; flag: string };
  compact?: boolean;
}) {
  const c = country.slug;
  const hot = (product.views ?? 0) >= 3000;
  return (
    <div className="group flex items-center gap-2.5 rounded-xl border bg-card px-2.5 py-2.5 transition-shadow hover:shadow-md sm:gap-3 sm:px-3">
      <Link href={`/${c}/marketplace/products/${product.slug}`} className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
        <ProductImage src={product.imageUrl} alt={product.name} emoji={product.emoji} size="sm" className="rounded-lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[13px] font-semibold leading-tight sm:text-sm">{product.name}</span>
            {product.origin === "COMMUNITY" ? (
              <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                Community
              </span>
            ) : null}
            {hot && !compact ? (
              <span className="hidden shrink-0 items-center gap-0.5 rounded-full bg-orange-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-orange-700 dark:bg-orange-950/60 dark:text-orange-300 sm:flex">
                <Flame className="size-2.5" /> popular
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="truncate">
              {product.categoryEmoji} {product.categoryName}
              {product.subName ? <span className="text-muted-foreground/70"> › {product.subName}</span> : null}
              <span className="text-muted-foreground/60"> · {product.unit}</span>
            </span>
          </div>
          {product.consensus ? (
            <div className="mt-1 inline-flex max-w-full items-center gap-1 truncate rounded-full border border-amber-200/80 bg-amber-50/70 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300">
              <Users className="size-2.5 shrink-0" aria-hidden />
              <span className="truncate">
                Community {fmtMoney(product.consensus.price, country)} · {product.consensus.count} report{product.consensus.count === 1 ? "" : "s"}
              </span>
            </div>
          ) : null}
        </div>
        <div className={compact ? "hidden" : "hidden shrink-0 md:block"} aria-hidden>
          <Sparkline data={product.spark} tone={product.dayPct != null ? (product.dayPct > 0.05 ? "up" : product.dayPct < -0.05 ? "down" : "flat") : "flat"} />
        </div>
        <div className="shrink-0 text-right">
          <div className="flex items-center justify-end gap-1.5">
            <span className="text-sm font-bold tabular-nums sm:text-[15px]">
              {product.bestPrice != null ? fmtMoney(product.bestPrice, country) : "—"}
            </span>
            {!product.bestInStock && product.bestPrice != null ? (
              <span className="text-[9px] font-semibold uppercase text-rose-500">oos</span>
            ) : null}
          </div>
          <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-muted-foreground">
            {product.bestShop ? (
              <>
                <ShopDot color={product.bestShop.color} />
                <span className="max-w-24 truncate">{product.bestShop.name}</span>
              </>
            ) : (
              <span>no provider</span>
            )}
            {product.providerCount > 0 ? <span className="text-muted-foreground/60">· {product.providerCount}</span> : null}
          </div>
          {product.unitPriceLabel ? (
            <div className="mt-0.5 text-[10px] font-medium text-muted-foreground/80">{product.unitPriceLabel}</div>
          ) : null}
          {compact ? (
            <div className="mt-1 flex justify-end">
              <DeltaBadge pct={product.dayPct} currency={country} />
            </div>
          ) : null}
        </div>
        {!compact ? (
          <div className="hidden w-16 shrink-0 text-right sm:block">
            <DeltaBadge pct={product.dayPct} abs={product.dayChange} currency={country} />
          </div>
        ) : null}
      </Link>
      <div className="flex shrink-0 flex-col items-center gap-1 sm:flex-row">
        {!compact ? (
          <div className="sm:hidden">
            <DeltaBadge pct={product.dayPct} currency={country} />
          </div>
        ) : null}
        <AddToCartButton
          country={c}
          item={{ slug: product.slug, name: product.name, emoji: product.emoji, unit: product.unit }}
        />
        {!compact ? <QuickViewButton country={country} slug={product.slug} name={product.name} /> : null}
      </div>
    </div>
  );
}

// Small card used on the home page (best picks / drops / trending)
export function ProductMiniCard({
  product,
  country,
  reason,
}: {
  product: ProductCard;
  country: { slug: string; currencySymbol: string; flag: string };
  reason?: string;
}) {
  const c = country.slug;
  return (
    <Link
      href={`/${c}/marketplace/products/${product.slug}`}
      className="flex items-center gap-3 rounded-xl border bg-card p-2.5 transition-shadow hover:shadow-md"
    >
      <ProductImage src={product.imageUrl} alt={product.name} emoji={product.emoji} size="md" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold leading-tight">{product.name}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="truncate">{product.unit} · {product.subName ?? product.categoryName}</span>
          {reason === "__popular" ? (
            <span className="flex shrink-0 items-center gap-0.5 font-medium text-orange-600 dark:text-orange-400">
              <Eye className="size-2.5" /> {(product.views ?? 0) >= 1000 ? `${Math.round((product.views ?? 0) / 1000)}k` : product.views ?? 0}
            </span>
          ) : null}
        </div>
        {reason && reason !== "__popular" ? <div className="mt-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">{reason}</div> : null}
      </div>
      <div className="text-right">
        <div className="text-sm font-bold tabular-nums">{product.bestPrice != null ? fmtMoney(product.bestPrice, country) : "—"}</div>
        <div className="mt-0.5"><DeltaBadge pct={product.dayPct} currency={country} /></div>
        <div className="mt-1"><Sparkline data={product.spark.slice(-14)} width={56} height={18} tone={product.dayPct != null ? (product.dayPct > 0.05 ? "up" : product.dayPct < -0.05 ? "down" : "flat") : "flat"} /></div>
      </div>
    </Link>
  );
}

export { Eye };
