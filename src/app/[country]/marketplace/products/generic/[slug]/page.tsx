import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, History, PackageSearch, Store } from "lucide-react";
import { getCountry } from "@/lib/market";
import { getGenericProductDetail } from "@/lib/generic-product";
import { fmtMoney } from "@/lib/format";
import { LazyIndexChart } from "@/components/site/lazy-charts";
import { ProductImage } from "@/components/site/product-image";
import { CountryFlag } from "@/components/site/country-flag";

type Params = { params: Promise<{ country: string; slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => Array.isArray(v) ? v[0] : v;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: countrySlug, slug } = await params;
  const country = await getCountry(countrySlug);
  if (!country) return {};
  const detail = await getGenericProductDetail(country.id, slug, 1, 1);
  return detail ? {
    title: `${detail.generic.name} prices and trends — ${country.name}`,
    description: `Compare ${detail.generic.name} products, suppliers and price changes in ${country.name}.`,
  } : {};
}

export default async function GenericProductPage({ params, searchParams }: Params) {
  const { country: countrySlug, slug } = await params;
  const country = await getCountry(countrySlug);
  if (!country) notFound();
  const sp = await searchParams;
  const q = one(sp.q) ?? ""; const shop = one(sp.shop) ?? ""; const brand = one(sp.brand) ?? ""; const unit = one(sp.unit) ?? "";
  const min = one(sp.min) ?? ""; const max = one(sp.max) ?? ""; const inStock = one(sp.stock) === "1";
  const page = Math.max(1, Number(one(sp.page) ?? 1) || 1);
  const detail = await getGenericProductDetail(country.id, slug, page, 24, { q, shop, brand, unit, minPrice: min ? Number(min) : undefined, maxPrice: max ? Number(max) : undefined, inStock });
  if (!detail) notFound();
  const categoryHref = detail.category.parent
    ? `/${country.slug}/marketplace/products?category=${detail.category.parent.slug}&sub=${detail.category.slug}`
    : `/${country.slug}/marketplace/products?category=${detail.category.slug}`;
  const totalPages = Math.max(1, Math.ceil(detail.productCount / 24));
  const moneyCountry = { currencySymbol: country.currencySymbol };
  const queryString = () => { const p = new URLSearchParams(); if (q) p.set("q", q); if (shop) p.set("shop", shop); if (brand) p.set("brand", brand); if (unit) p.set("unit", unit); if (min) p.set("min", min); if (max) p.set("max", max); if (inStock) p.set("stock", "1"); return p; };
  const pageHref = (nextPage: number) => { const p = queryString(); if (nextPage > 1) p.set("page", String(nextPage)); return `?${p.toString()}`; };

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <Link href={`/${country.slug}`} className="inline-flex items-center gap-1 hover:text-foreground"><CountryFlag flag={country.flag} code={country.code} slug={country.slug} /> {country.name}</Link>
        <span className="inline-flex items-center gap-1"><ChevronRight className="size-3" /><Link href={`/${country.slug}/marketplace/products`} className="hover:text-foreground">Products</Link></span>
        {detail.category.parent ? <span className="inline-flex items-center gap-1"><ChevronRight className="size-3" /><Link href={`/${country.slug}/marketplace/products?category=${detail.category.parent.slug}`} className="hover:text-foreground">{detail.category.parent.name}</Link></span> : null}
        <span className="inline-flex items-center gap-1"><ChevronRight className="size-3" /><Link href={categoryHref} className="hover:text-foreground">{detail.category.name}</Link></span>
        <span className="inline-flex items-center gap-1 text-foreground"><ChevronRight className="size-3" />{detail.generic.name}</span>
      </nav>

      <header className="rounded-2xl border bg-card p-5">
        <div className="flex items-start gap-3">
          <span className="text-3xl" aria-hidden>{detail.category.emoji}</span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Generic product</p>
            <h1 className="text-2xl font-bold tracking-tight">{detail.generic.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {detail.productCount.toLocaleString()} exact products from {detail.supplierCount.toLocaleString()} suppliers. Brands, varieties and pack sizes remain separate product records.
            </p>
          </div>
        </div>
      </header>

      <section className="rounded-2xl border bg-card p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <History className="size-4 text-primary" />
          <div><h2 className="font-semibold">{detail.generic.name} price trend</h2><p className="text-xs text-muted-foreground">Index starts at 100 and gives every exact product equal weight, so large packs or prolific brands do not dominate.</p></div>
        </div>
        <LazyIndexChart series={detail.trend} height={230} />
      </section>

      <form method="get" className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
        <label className="min-w-[180px] flex-1 text-xs font-medium">Search exact products<input name="q" defaultValue={q} placeholder="Brand, variety or name" className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm" /></label>
        <label className="text-xs font-medium">Shop<input name="shop" defaultValue={shop} placeholder="Shop slug" className="mt-1 h-9 w-32 rounded-md border bg-background px-2 text-sm" /></label>
        <label className="text-xs font-medium">Brand<input name="brand" defaultValue={brand} placeholder="Brand" className="mt-1 h-9 w-28 rounded-md border bg-background px-2 text-sm" /></label>
        <label className="text-xs font-medium">Unit<input name="unit" defaultValue={unit} placeholder="e.g. 1 kg" className="mt-1 h-9 w-24 rounded-md border bg-background px-2 text-sm" /></label>
        <label className="text-xs font-medium">Min<input name="min" defaultValue={min} type="number" min="0" step="0.01" className="mt-1 h-9 w-20 rounded-md border bg-background px-2 text-sm" /></label>
        <label className="text-xs font-medium">Max<input name="max" defaultValue={max} type="number" min="0" step="0.01" className="mt-1 h-9 w-20 rounded-md border bg-background px-2 text-sm" /></label>
        <label className="flex h-9 items-center gap-1 rounded-md border px-2 text-xs"><input type="checkbox" name="stock" value="1" defaultChecked={inStock} /> In stock</label>
        <button className="h-9 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">Filter</button>
        {queryString().toString() ? <Link href={`/${country.slug}/marketplace/products/generic/${slug}`} className="h-9 rounded-md border px-3 py-1.5 text-sm">Clear</Link> : null}
      </form>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="space-y-3">
          <div className="flex items-center gap-2"><PackageSearch className="size-4 text-primary" /><h2 className="font-semibold">Exact products</h2></div>
          <div className="grid gap-2 sm:grid-cols-2">
            {detail.products.map((product) => (
              <Link key={product.slug} href={`/${country.slug}/marketplace/products/${product.slug}`} className="flex min-w-0 gap-3 rounded-xl border bg-card p-3 hover:border-primary/30 hover:bg-accent/40">
                <ProductImage src={product.imageUrl} alt={product.name} emoji={product.emoji} size="sm" className="shrink-0 rounded-lg" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{product.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[product.brand, product.unit].filter(Boolean).join(" · ") || "Exact shop item"}</span>
                  <span className="mt-1 block text-xs">{product.bestPrice != null ? <><b>{fmtMoney(product.bestPrice, moneyCountry)}</b>{product.bestShop ? ` at ${product.bestShop}` : ""}</> : "No current in-stock price"}</span>
                </span>
              </Link>
            ))}
          </div>
          {totalPages > 1 ? <div className="flex items-center justify-between text-sm"><span>Page {page} of {totalPages}</span><span className="flex gap-2">{page > 1 ? <Link className="rounded-md border px-3 py-1.5 hover:bg-accent" href={pageHref(page - 1)}>Previous</Link> : null}{page < totalPages ? <Link className="rounded-md border px-3 py-1.5 hover:bg-accent" href={pageHref(page + 1)}>Next</Link> : null}</span></div> : null}
        </section>

        <aside className="space-y-5">
          <section className="rounded-xl border bg-card p-4">
            <div className="mb-3 flex items-center gap-2"><Store className="size-4 text-primary" /><h2 className="font-semibold">Suppliers</h2></div>
            <div className="space-y-2">
              {detail.suppliers.map((supplier) => <div key={supplier.slug} className="flex items-center justify-between gap-2 text-sm"><span className="inline-flex min-w-0 items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{ background: supplier.color }} /><span className="truncate">{supplier.name}</span></span><span className="shrink-0 text-xs text-muted-foreground">{supplier.productCount} items{supplier.lowestPrice != null ? ` · from ${fmtMoney(supplier.lowestPrice, moneyCountry)}` : ""}</span></div>)}
              {!detail.suppliers.length ? <p className="text-sm text-muted-foreground">No supplier currently has this group in stock.</p> : null}
            </div>
          </section>

          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-3 font-semibold">Recent price changes</h2>
            <div className="space-y-3">
              {detail.changes.map((change, index) => <Link key={`${change.productSlug}-${change.day}-${index}`} href={`/${country.slug}/marketplace/products/${change.productSlug}`} className="block text-xs hover:text-primary"><span className="block truncate font-medium">{change.productName}</span><span className="text-muted-foreground">{change.shopName} · {fmtMoney(change.from, moneyCountry)} → {fmtMoney(change.to, moneyCountry)} · {change.pct > 0 ? "+" : ""}{change.pct}%</span></Link>)}
              {!detail.changes.length ? <p className="text-xs text-muted-foreground">No verified in-stock price changes yet.</p> : null}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
