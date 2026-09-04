"use client";

// Filters for the products page — everything lives in the URL (shareable, SSR).
// ALL filters live in a modal (compact trigger button shows the active count),
// with the quick search + sort always visible. Facets are meta-map driven and
// CONTEXT-AWARE: picking a category re-derives subcategory / brand / unit /
// price-range options (server passes facets scoped to the active category).
// The shop facet shows the TOP 5 stores by coverage plus "+N more stores we
// track" — the count communicates we track more than we show.
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X, ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useUiModal } from "./modal-store";

type Category = {
  slug: string;
  name: string;
  emoji: string;
  count: number;
  units: string[];
  subs: { slug: string; name: string; emoji: string; count: number; units: string[]; brands: string[] }[];
};
type Facets = {
  shops: { slug: string; name: string; color: string; count: number }[];
  shopsTotal: number;
  brands: { name: string; count: number }[];
  units: { name: string; count: number }[];
  priceMin: number | null;
  priceMax: number | null;
  totalProducts: number;
};

export function ProductsFilters({
  countrySlug,
  categories,
  facets,
  currencySymbol,
  q,
  category,
  sub,
  shop,
  brand,
  unit,
  minPrice,
  maxPrice,
  sort,
  inStock,
  hasCommunity,
}: {
  countrySlug: string;
  categories: Category[];
  facets: Facets | null;
  currencySymbol: string;
  q: string;
  category: string;
  sub: string;
  shop: string;
  brand: string;
  unit: string;
  minPrice: string;
  maxPrice: string;
  sort: string;
  inStock: boolean;
  hasCommunity: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [text, setText] = useState(q);
  const [open, setOpen] = useState(false);
  const [allShops, setAllShops] = useState(false);
  // sync prop → state during render (React-recommended pattern)
  const [lastQ, setLastQ] = useState(q);
  if (q !== lastQ) {
    setLastQ(q);
    setText(q);
  }
  const activeCount =
    (category ? 1 : 0) + (sub ? 1 : 0) + (shop ? 1 : 0) + (brand ? 1 : 0) + (unit ? 1 : 0) +
    (minPrice || maxPrice ? 1 : 0) + (inStock ? 1 : 0) + (hasCommunity ? 1 : 0);

  const activeCat = categories.find((c) => c.slug === category) ?? null;

  const push = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === "") next.delete(k);
      else next.set(k, v);
    }
    next.delete("page");
    router.replace(`/${countrySlug}/marketplace/products${next.toString() ? "?" + next.toString() : ""}`, { scroll: false });
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if (text !== q) push({ q: text.trim() || null });
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  // local modal state — applied via the URL on "Apply"
  const [mCat, setMCat] = useState(category);
  const [mSub, setMSub] = useState(sub);
  const [mShop, setMShop] = useState(shop);
  const [mBrand, setMBrand] = useState(brand);
  const [mUnit, setMUnit] = useState(unit);
  const [mMin, setMMin] = useState(minPrice);
  const [mMax, setMMax] = useState(maxPrice);
  const [mStock, setMStock] = useState(inStock);
  const [mCommunity, setMCommunity] = useState(hasCommunity);

  // open the modal with fresh state copied from the URL (no setState-in-effect)
  const openFilters = () => {
    setMCat(category); setMSub(sub); setMShop(shop); setMBrand(brand); setMUnit(unit);
    setMMin(minPrice); setMMax(maxPrice); setMStock(inStock); setMCommunity(hasCommunity);
    setOpen(true);
  };

  const apply = () => {
    // changing the category resets the sub (facet options re-derive)
    push({
      category: mCat || null,
      sub: mCat === category ? mSub || null : null,
      shop: mShop || null,
      brand: mBrand || null,
      unit: mUnit || null,
      min: mMin || null,
      max: mMax || null,
      stock: mStock ? "1" : null,
      community: mCommunity ? "1" : null,
    });
    setOpen(false);
  };

  const clearAll = () => {
    setMCat(""); setMSub(""); setMShop(""); setMBrand(""); setMUnit(""); setMMin(""); setMMax("");
    setMStock(false); setMCommunity(false);
    push({ category: null, sub: null, shop: null, brand: null, unit: null, min: null, max: null, stock: null, community: null, q: q || null });
    setOpen(false);
  };

  // when the modal's category changes, sub resets and facets come from server
  const modalCat = categories.find((c) => c.slug === mCat) ?? null;

  const topShops = facets ? facets.shops.slice(0, 5) : [];
  const moreShops = facets ? Math.max(0, facets.shops.length - 5) : 0;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search products, brands, categories…"
            className="h-9 rounded-full pl-8"
            aria-label="Filter products"
          />
          {text ? (
            <button
              onClick={() => setText("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
        <select
          value={sort}
          onChange={(e) => push({ sort: e.target.value })}
          className="h-9 rounded-full border bg-card px-3 text-[13px] font-medium outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          aria-label="Sort products"
        >
          <option value="trending">Trending</option>
          <option value="popular">Most viewed</option>
          <option value="drop">Biggest drops</option>
          <option value="rise">Biggest rises</option>
          <option value="price-asc">Price: low → high</option>
          <option value="price-desc">Price: high → low</option>
          <option value="community">Most reported</option>
          <option value="name">A → Z</option>
        </select>
        <Button
          variant={activeCount ? "default" : "outline"}
          size="sm"
          onClick={openFilters}
          aria-expanded={open}
          className="h-9 rounded-full px-3 text-[13px] font-medium"
        >
          <SlidersHorizontal className="size-3.5" />
          <span className="hidden sm:inline">Filters</span>
          {activeCount ? (
            <span className={cn(
              "flex size-4 items-center justify-center rounded-full text-[10px] font-bold",
              activeCount ? "bg-primary-foreground/25" : "bg-muted"
            )}>
              {activeCount}
            </span>
          ) : null}
        </Button>
      </div>

      {/* active filter chips (context line) */}
      {activeCount ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-semibold uppercase tracking-wide text-muted-foreground">Active:</span>
          {activeCat ? <Chip label={`${activeCat.emoji} ${activeCat.name}`} onClick={() => push({ category: null, sub: null })} /> : null}
          {sub && activeCat ? <Chip label={activeCat.subs.find((s) => s.slug === sub)?.name ?? sub} onClick={() => push({ sub: null })} /> : null}
          {shop ? <Chip label={`🏪 ${facets?.shops.find((s) => s.slug === shop)?.name ?? shop}`} onClick={() => push({ shop: null })} /> : null}
          {brand ? <Chip label={`🏷️ ${brand}`} onClick={() => push({ brand: null })} /> : null}
          {unit ? <Chip label={`⚖️ ${unit}`} onClick={() => push({ unit: null })} /> : null}
          {minPrice || maxPrice ? (
            <Chip
              label={`💵 ${minPrice || "…"} – ${maxPrice || "…"}`}
              onClick={() => push({ min: null, max: null })}
            />
          ) : null}
          {inStock ? <Chip label="In stock" onClick={() => push({ stock: null })} /> : null}
          {hasCommunity ? <Chip label="👥 community price" onClick={() => push({ community: null })} /> : null}
          <button onClick={clearAll} className="ml-1 font-semibold text-primary hover:underline">
            clear all
          </button>
        </div>
      ) : null}

      {/* meta hint line for the active scope */}
      {activeCat && !sub && activeCat.units.length ? (
        <p className="text-[11px] text-muted-foreground">
          Sold in {activeCat.units.slice(0, 3).join(", ")} — filters and meta work together below.
        </p>
      ) : null}

      {/* ---------------- the FILTERS modal ---------------- */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <SlidersHorizontal className="size-4 text-primary" /> Filters
              {facets ? (
                <span className="ml-auto text-[11px] font-normal text-muted-foreground">
                  {facets.totalProducts} products in scope
                </span>
              ) : null}
            </DialogTitle>
            <DialogDescription>
              Category, store, brand, unit and price all work together — picking a category updates the other options.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* category */}
            <section className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Category</p>
              <div className="flex flex-wrap gap-1.5">
                <ToggleChip active={!mCat} onClick={() => { setMCat(""); setMSub(""); }}>All</ToggleChip>
                {categories.map((c) => (
                  <ToggleChip key={c.slug} active={mCat === c.slug} onClick={() => { setMCat(c.slug === mCat ? "" : c.slug); setMSub(""); }}>
                    {c.emoji} {c.name} <span className="opacity-50">{c.count}</span>
                  </ToggleChip>
                ))}
              </div>
            </section>

            {/* subcategory — options follow the category pick */}
            {modalCat && modalCat.subs.length ? (
              <section className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                  {modalCat.emoji} {modalCat.name} · subcategory
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <ToggleChip active={!mSub} onClick={() => setMSub("")}>All</ToggleChip>
                  {modalCat.subs.map((s) => (
                    <ToggleChip key={s.slug} active={mSub === s.slug} onClick={() => setMSub(s.slug === mSub ? "" : s.slug)}>
                      {s.emoji} {s.name} <span className="opacity-50">{s.count}</span>
                    </ToggleChip>
                  ))}
                </div>
              </section>
            ) : null}

            {/* top 5 stores + "+N more" */}
            {facets && topShops.length ? (
              <section className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                  Top 5 stores {moreShops ? <span className="font-normal normal-case">· we track {facets.shopsTotal}</span> : null}
                </p>
                <div className="space-y-1.5">
                  {(allShops ? facets.shops : topShops).map((s) => (
                    <button
                      key={s.slug}
                      onClick={() => setMShop(s.slug === mShop ? "" : s.slug)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium",
                        mShop === s.slug ? "border-primary bg-primary/10 text-primary" : "bg-card hover:bg-accent"
                      )}
                    >
                      <span className="size-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                      <span className="min-w-0 flex-1 truncate text-left">{s.name}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{s.count} items</span>
                    </button>
                  ))}
                  {mShop && !topShops.concat(facets.shops.slice(0, 20)).some((s) => s.slug === mShop) ? (
                    <p className="text-[11px] text-muted-foreground">+ selected store from your current filter</p>
                  ) : null}
                  {moreShops ? (
                    <button
                      onClick={() => setAllShops((v) => !v)}
                      className="flex w-full items-center justify-center gap-1 rounded-lg border border-dashed px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground hover:bg-accent"
                    >
                      {allShops ? "Show top 5" : `+${moreShops} more stores we track`}
                      <ChevronDown className={cn("size-3 transition-transform", allShops && "rotate-180")} />
                    </button>
                  ) : null}
                </div>
              </section>
            ) : null}

            {/* brand + unit facets — scoped to the category */}
            <div className="grid gap-4 sm:grid-cols-2">
              {facets && facets.brands.length ? (
                <section className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Brand</p>
                  <div className="flex flex-wrap gap-1.5">
                    <ToggleChip active={!mBrand} onClick={() => setMBrand("")}>Any</ToggleChip>
                    {facets.brands.slice(0, 10).map((b) => (
                      <ToggleChip key={b.name} active={mBrand === b.name} onClick={() => setMBrand(b.name === mBrand ? "" : b.name)}>
                        {b.name} <span className="opacity-50">{b.count}</span>
                      </ToggleChip>
                    ))}
                  </div>
                </section>
              ) : null}
              {facets && facets.units.length ? (
                <section className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Unit</p>
                  <div className="flex flex-wrap gap-1.5">
                    <ToggleChip active={!mUnit} onClick={() => setMUnit("")}>Any</ToggleChip>
                    {facets.units.slice(0, 10).map((u) => (
                      <ToggleChip key={u.name} active={mUnit === u.name} onClick={() => setMUnit(u.name === mUnit ? "" : u.name)}>
                        {u.name} <span className="opacity-50">{u.count}</span>
                      </ToggleChip>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>

            {/* price range */}
            <section className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                Price range {facets?.priceMin != null ? <span className="font-normal normal-case">({currencySymbol}{facets.priceMin} – {currencySymbol}{facets.priceMax})</span> : null}
              </p>
              <div className="flex items-center gap-2">
                <Input
                  type="number" min={0} inputMode="numeric"
                  placeholder={`from ${facets?.priceMin ?? 0}`}
                  value={mMin}
                  onChange={(e) => setMMin(e.target.value)}
                  className="h-9"
                  aria-label="Minimum price"
                />
                <span className="text-muted-foreground">–</span>
                <Input
                  type="number" min={0} inputMode="numeric"
                  placeholder={`to ${facets?.priceMax ?? "∞"}`}
                  value={mMax}
                  onChange={(e) => setMMax(e.target.value)}
                  className="h-9"
                  aria-label="Maximum price"
                />
              </div>
            </section>

            {/* toggles */}
            <section className="flex flex-wrap gap-1.5">
              <ToggleChip active={mStock} onClick={() => setMStock(!mStock)}>In stock only</ToggleChip>
              <ToggleChip active={mCommunity} onClick={() => setMCommunity(!mCommunity)}>👥 Has community price</ToggleChip>
            </section>
          </div>

          <DialogFooter className="mt-2 gap-2 sm:justify-between">
            <Button variant="ghost" size="sm" className="rounded-full" onClick={clearAll}>
              Clear all
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="rounded-full" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" className="rounded-full" onClick={apply}>
                Apply filters
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Chip({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 font-medium hover:bg-accent"
    >
      {label} <X className="size-2.5" />
    </button>
  );
}

function ToggleChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1 text-xs font-medium",
        active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent"
      )}
    >
      {children}
    </button>
  );
}
