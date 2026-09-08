"use client";

import dynamic from "next/dynamic";

const ChartLoading = ({ height }: { height: number }) => (
  <div className="w-full animate-pulse rounded-xl bg-muted/40" style={{ height }} aria-label="Loading chart" />
);

export const LazyIndexChart = dynamic(
  () => import("./charts").then((module) => module.IndexChart),
  { ssr: false, loading: () => <ChartLoading height={180} /> },
);

export const LazyHistoryChart = dynamic(
  () => import("./charts").then((module) => module.HistoryChart),
  { ssr: false, loading: () => <ChartLoading height={260} /> },
);

export const LazyCategoryTrendChart = dynamic(
  () => import("./charts").then((module) => module.CategoryTrendChart),
  { ssr: false, loading: () => <ChartLoading height={280} /> },
);

export const LazyShopTrendChart = dynamic(
  () => import("./charts").then((module) => module.ShopTrendChart),
  { ssr: false, loading: () => <ChartLoading height={280} /> },
);
