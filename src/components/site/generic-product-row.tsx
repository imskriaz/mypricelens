import Link from "next/link";
import { Layers3, Store } from "lucide-react";
import type { GenericProductCard } from "@/lib/generic-product";
import { fmtMoney } from "@/lib/format";
import { ProductImage } from "./product-image";

export function GenericProductRow({ item, country }: { item: GenericProductCard; country: { slug: string; currencySymbol: string } }) {
  return (
    <Link href={`/${country.slug}/marketplace/products/generic/${item.slug}`} className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-3 transition-colors hover:border-primary/30 hover:bg-accent/40">
      <ProductImage src={item.imageUrl} alt="" emoji={item.categoryEmoji} size="sm" className="shrink-0 rounded-lg" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{item.name}</span>
        <span className="block truncate text-xs text-muted-foreground">
          {[item.parentCategoryName, item.categoryName].filter(Boolean).join(" › ")}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Layers3 className="size-3" />{item.productCount} exact product{item.productCount === 1 ? "" : "s"}</span>
          <span className="inline-flex items-center gap-1"><Store className="size-3" />{item.supplierCount} supplier{item.supplierCount === 1 ? "" : "s"}</span>
        </span>
      </span>
      <span className="shrink-0 text-right text-xs">
        {item.bestPrice != null ? <><span className="block text-muted-foreground">from</span><b>{fmtMoney(item.bestPrice, country)}</b></> : <span className="text-muted-foreground">History only</span>}
      </span>
    </Link>
  );
}

