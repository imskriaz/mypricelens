"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import type { IndexChart, HistoryChart, CategoryTrendChart, ShopTrendChart } from "./charts";

const ChartLoading = ({ height }: { height: number }) => (
  <div className="w-full animate-pulse rounded-xl bg-muted/40" style={{ height }} aria-label="Loading chart" />
);

const DynamicIndexChart = dynamic(
  () => import("./charts").then((module) => module.IndexChart),
  { ssr: false, loading: () => <ChartLoading height={180} /> },
);

const DynamicHistoryChart = dynamic(
  () => import("./charts").then((module) => module.HistoryChart),
  { ssr: false, loading: () => <ChartLoading height={260} /> },
);

const DynamicCategoryTrendChart = dynamic(
  () => import("./charts").then((module) => module.CategoryTrendChart),
  { ssr: false, loading: () => <ChartLoading height={240} /> },
);

const DynamicShopTrendChart = dynamic(
  () => import("./charts").then((module) => module.ShopTrendChart),
  { ssr: false, loading: () => <ChartLoading height={240} /> },
);

/** Mount once near the viewport so offscreen charts do not download or hydrate. */
function VisibleChart({ height, children }: { height: number; children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "200px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={container} style={{ minHeight: height }} data-chart-state={visible ? "visible" : "deferred"}>
      {visible ? children : <ChartLoading height={height} />}
    </div>
  );
}

export function LazyIndexChart(props: ComponentProps<typeof IndexChart>) {
  return <VisibleChart height={props.height ?? 180}><DynamicIndexChart {...props} /></VisibleChart>;
}

export function LazyHistoryChart(props: ComponentProps<typeof HistoryChart>) {
  return <VisibleChart height={props.height ?? 260}><DynamicHistoryChart {...props} /></VisibleChart>;
}

export function LazyCategoryTrendChart(props: ComponentProps<typeof CategoryTrendChart>) {
  return <VisibleChart height={props.height ?? 240}><DynamicCategoryTrendChart {...props} /></VisibleChart>;
}

export function LazyShopTrendChart(props: ComponentProps<typeof ShopTrendChart>) {
  return <VisibleChart height={props.height ?? 240}><DynamicShopTrendChart {...props} /></VisibleChart>;
}
