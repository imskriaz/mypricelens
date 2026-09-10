"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ProductCard } from "@/lib/market";
import { AdSlot } from "./ad-slot";

const loadProductRow = () => import("./product-row");
const LoadedProductRow = dynamic(
  () => loadProductRow().then((module) => module.ProductRow),
  { loading: () => <div className="h-[74px] animate-pulse rounded-xl border bg-muted/30" aria-hidden /> },
);

type Props = {
  country: { slug: string; currencySymbol: string; flag: string };
  initialIds: string[];
  initialPage: number;
  totalPages: number;
  queryString: string;
  previousPageUrl: string | null;
  nextPageUrl: string | null;
};

type CatalogResponse = {
  items: ProductCard[];
  total: number;
  page: number;
  perPage: number;
};

export function InfiniteProductList({
  country,
  initialIds,
  initialPage,
  totalPages,
  queryString,
  previousPageUrl,
  nextPageUrl,
}: Props) {
  const [pages, setPages] = useState<ProductCard[][]>([]);
  const [lastPage, setLastPage] = useState(initialPage);
  const [knownTotalPages, setKnownTotalPages] = useState(totalPages);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingRef = useRef(false);
  const request = useRef<AbortController | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const hasMore = lastPage < knownTotalPages;
  const appendedCount = pages.reduce((sum, pageItems) => sum + pageItems.length, 0);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMore) return;
    loadingRef.current = true;
    const targetPage = lastPage + 1;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams(queryString);
      params.set("country", country.slug);
      params.set("page", String(targetPage));
      const [, response] = await Promise.all([
        loadProductRow(),
        fetch(`/api/catalog/products?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
          headers: { accept: "application/json" },
        }),
      ]);
      if (!response.ok) throw new Error(`Request returned ${response.status}`);
      const result = await response.json() as CatalogResponse;
      if (result.page !== targetPage) throw new Error("Unexpected catalog page");
      setPages((current) => {
        const seen = new Set(initialIds);
        for (const pageItems of current) {
          for (const item of pageItems) seen.add(item.id);
        }
        return [...current, result.items.filter((item) => !seen.has(item.id))];
      });
      setLastPage(result.page);
      setKnownTotalPages(Math.max(1, Math.ceil(result.total / result.perPage)));
    } catch (caught) {
      if (controller.signal.aborted) return;
      setError(caught instanceof Error ? caught.message : "Could not load more products");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
      loadingRef.current = false;
    }
  }, [country.slug, hasMore, initialIds, lastPage, queryString]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasMore || loading || error || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMore();
    }, { rootMargin: "320px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [error, hasMore, lastPage, loadMore, loading]);

  if (totalPages <= 1) return null;

  return (
    <>
      {pages.map((pageItems, pageIndex) => (
        <div key={initialPage + pageIndex + 1} className="contents">
          {pageItems.map((product, itemIndex) => (
            <div
              key={product.id}
              className="space-y-1.5 [contain-intrinsic-size:auto_74px] [content-visibility:auto]"
            >
              <LoadedProductRow product={product} country={country} />
              {itemIndex === 11 ? <AdSlot placement="products-mid" variant="card" /> : null}
            </div>
          ))}
        </div>
      ))}
      <div ref={sentinel} className="pt-2" aria-hidden />
      <nav className="flex flex-wrap items-center justify-center gap-2 pt-1" aria-label="Catalog loading">
        {previousPageUrl ? (
          <Link href={previousPageUrl} prefetch={false} className="flex h-9 items-center gap-1 rounded-full border bg-card px-3 text-sm hover:bg-accent">
            <ChevronLeft className="size-4" /> Previous page
          </Link>
        ) : null}
        {hasMore ? (
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loading}
            aria-busy={loading}
            className="flex h-9 items-center gap-1.5 rounded-full border bg-card px-4 text-sm font-medium hover:bg-accent disabled:cursor-wait disabled:opacity-60"
          >
            {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
            {loading ? "Loading…" : "Load more"}
          </button>
        ) : appendedCount ? (
          <span className="px-3 text-sm text-muted-foreground">All products loaded</span>
        ) : null}
        <span className="text-xs tabular-nums text-muted-foreground">Page {lastPage} / {knownTotalPages}</span>
      </nav>
      <p className="min-h-5 text-center text-xs text-muted-foreground" role="status" aria-live="polite">
        {error ? `Could not load more products: ${error}. Use Load more to retry.` : appendedCount ? `${appendedCount} more product${appendedCount === 1 ? "" : "s"} loaded.` : ""}
      </p>
      {nextPageUrl ? (
        <noscript>
          <p className="text-center"><a className="text-sm font-medium text-primary underline" href={nextPageUrl}>Next page</a></p>
        </noscript>
      ) : null}
    </>
  );
}
