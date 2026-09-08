import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ChevronLeft, ChevronRight, PackageX } from "lucide-react";
import { getCountry, getProductCards, getCategoryTree, getProductsFacets } from "@/lib/market";
import { getSiteConfig } from "@/lib/config";
import { getCurrentUser } from "@/lib/auth";
import { makeT } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { ProductRow } from "@/components/site/product-row";
import { ProductsFilters } from "@/components/site/filters";
import { SubmitProductButton } from "@/components/site/submit-product";
import { AdSlot } from "@/components/site/ad-slot";
import { MarketplaceTabs } from "@/components/site/section-nav";
import { CountryFlag } from "@/components/site/country-flag";
import { db } from "@/lib/db";

type Params = {
  params: Promise<{ country: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { country: slug } = await params;
  const country = await getCountry(slug);
  if (!country) return {};
  return {
    title: `All products — ${country.name}`,
    description: `Browse products in ${country.name} with best prices, provider coverage, community reports and 30-day trends.`,
  };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ProductsPage({ params, searchParams }: Params) {
  const { country: slug } = await params;
  const sp = await searchParams;
  const country = await getCountry(slug);
  if (!country) notFound();

  const config = await getSiteConfig();
  const q = one(sp.q) ?? "";
  const category = one(sp.category) ?? "";
  const sub = one(sp.sub) ?? "";
  const shop = one(sp.shop) ?? "";
  const brand = one(sp.brand) ?? "";
  const unit = one(sp.unit) ?? "";
  const minPrice = one(sp.min) ?? "";
  const maxPrice = one(sp.max) ?? "";
  const sort = one(sp.sort) ?? "trending";
  const inStock = one(sp.stock) === "1";
  const hasCommunity = one(sp.community) === "1";
  const page = Math.max(1, Number(one(sp.page) ?? "1") || 1);
  const perPage = Number(config["display.rowsPerPage"] ?? 24);
  const consensusWindow = Number(config["community.consensusWindowDays"] ?? 30);

  const [list, user, tree, facets, shops] = await Promise.all([
    getProductCards(
      country,
      {
        q, category, sub, sort, inStock, hasCommunity, page, perPage,
        shop: shop || undefined,
        brand: brand || undefined,
        unit: unit || undefined,
        minPrice: minPrice ? Number(minPrice) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
      },
      consensusWindow
    ),
    getCurrentUser(),
    getCategoryTree(country),
    // facets re-derive with the active category/sub so modal options update together
    getProductsFacets(country, { category: category || undefined, sub: sub || undefined }),
    db.shop.findMany({ where: { countryId: country.id, status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const categories = tree.map((c) => ({
    slug: c.slug, name: c.name, emoji: c.emoji, count: c.count,
    units: c.units, subs: c.subs.map((s) => ({ slug: s.slug, name: s.name, emoji: s.emoji, count: s.count, units: s.units, brands: s.brands })),
  }));
  const activeCat = categories.find((c) => c.slug === category) ?? null;
  const activeSub = activeCat?.subs.find((s) => s.slug === sub) ?? null;

  const totalPages = Math.max(1, Math.ceil(list.total / list.perPage));
  const mkPageUrl = (p: number) => {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (category) next.set("category", category);
    if (sub) next.set("sub", sub);
    if (shop) next.set("shop", shop);
    if (brand) next.set("brand", brand);
    if (unit) next.set("unit", unit);
    if (minPrice) next.set("min", minPrice);
    if (maxPrice) next.set("max", maxPrice);
    if (sort !== "trending") next.set("sort", sort);
    if (inStock) next.set("stock", "1");
    if (hasCommunity) next.set("community", "1");
    if (p > 1) next.set("page", String(p));
    return `/${country.slug}/marketplace/products${next.toString() ? "?" + next.toString() : ""}`;
  };

  const c = { slug: country.slug, currencySymbol: country.currencySymbol, flag: country.flag };
  const t = makeT(await getLang());

  return (
    <div className="space-y-4">
      <div>
        <div>
          <h1 className="text-lg font-bold tracking-tight sm:text-xl">
            <CountryFlag flag={country.flag} code={country.code} slug={country.slug} /> Marketplace ·{" "}
            {activeSub ? (
              <>
                {activeCat?.name} <span className="text-muted-foreground">›</span> {activeSub.name}
              </>
            ) : activeCat ? (
              activeCat.name
            ) : q ? (
              `“${q}”`
            ) : (
              t("products.title")
            )}{" "}
            <span className="font-normal text-muted-foreground">· {list.total} {t("products.tracked")}</span>
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
            {activeSub?.units.length
              ? `Sold in ${activeSub.units.slice(0, 3).join(", ")}${activeSub.brands.length ? ` · common brands: ${activeSub.brands.slice(0, 3).join(", ")}` : ""}`
              : activeCat?.units.length
                ? `Sold in ${activeCat.units.slice(0, 3).join(", ")} — best current provider price first, community consensus as its own signal.`
                : "Compare the latest shop prices and see what community members have paid."}
          </p>
        </div>
      </div>

      <MarketplaceTabs
        countrySlug={country.slug}
        active="products"
        action={Boolean(config["community.userProductsEnabled"]) ? (
          <SubmitProductButton
            countrySlug={country.slug}
            categories={categories.map((x) => ({ slug: x.slug, name: x.name, emoji: x.emoji, subs: x.subs.map((s) => ({ slug: s.slug, name: s.name })) }))}
            signedIn={!!user}
            currencySymbol={country.currencySymbol}
            shops={shops}
          />
        ) : null}
      />

      <ProductsFilters
        countrySlug={country.slug}
        categories={categories}
        facets={facets}
        currencySymbol={country.currencySymbol}
        q={q}
        category={category}
        sub={sub}
        shop={shop}
        brand={brand}
        unit={unit}
        minPrice={minPrice}
        maxPrice={maxPrice}
        sort={sort}
        inStock={inStock}
        hasCommunity={hasCommunity}
      />

      {list.items.length ? (
        <div className="space-y-1.5">
          {list.items.map((p, i) => (
            <div key={p.id} className="space-y-1.5">
              <ProductRow product={p} country={c} />
              {i === 11 ? <AdSlot placement="products-mid" variant="card" /> : null}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
          <PackageX className="size-8 text-muted-foreground" />
          <p className="text-sm font-medium">{t("products.noMatch")}</p>
          <p className="max-w-sm text-xs text-muted-foreground">
            Try clearing the search or category. If a product you buy is missing, you can list it yourself —
            other users will thank you.
          </p>
          {Boolean(config["community.userProductsEnabled"]) ? (
            <SubmitProductButton
              countrySlug={country.slug}
              categories={categories.map((x) => ({ slug: x.slug, name: x.name, emoji: x.emoji, subs: x.subs.map((s) => ({ slug: s.slug, name: s.name })) }))}
              signedIn={!!user}
              currencySymbol={country.currencySymbol}
              shops={shops}
            />
          ) : null}
        </div>
      )}

      {totalPages > 1 ? (
        <nav className="flex items-center justify-center gap-1.5 pt-2" aria-label="Pagination">
          <Link
            href={mkPageUrl(Math.max(1, page - 1))}
            aria-disabled={page <= 1}
            className={`flex size-9 items-center justify-center rounded-full border bg-card ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-accent"}`}
          >
            <ChevronLeft className="size-4" />
          </Link>
          <span className="px-2 text-sm tabular-nums text-muted-foreground">Page {page} / {totalPages}</span>
          <Link
            href={mkPageUrl(Math.min(totalPages, page + 1))}
            aria-disabled={page >= totalPages}
            className={`flex size-9 items-center justify-center rounded-full border bg-card ${page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-accent"}`}
          >
            <ChevronRight className="size-4" />
          </Link>
        </nav>
      ) : null}
    </div>
  );
}
