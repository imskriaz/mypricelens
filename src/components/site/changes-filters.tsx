"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { CalendarRange, Sunrise } from "lucide-react";
import { fmtDateFull } from "@/lib/format";
import { cn } from "@/lib/utils";

// Filters for the trends page's "Price changes" tab. Two modes:
//   "day"   — one snapshot vs the previous day
//   "range" — ANY from → to date window (values compared across the range)
// All pushes keep tab=changes (the tab lives under /trends now).
export function ChangesFilters({
  countrySlug,
  dates,
  date,
  from,
  to,
  mode,
  dir,
  category,
  categories,
}: {
  countrySlug: string;
  dates: string[];
  date: string;
  from: string;
  to: string;
  mode: "day" | "range";
  dir: string;
  category: string;
  categories: { slug: string; name: string; emoji: string }[];
}) {
  const router = useRouter();
  const params = useSearchParams();

  const push = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    next.set("tab", "changes");
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    router.replace(`/${countrySlug}/trends/changes${next.toString() ? "?" + next.toString() : ""}`, { scroll: false });
  };

  const sorted = [...dates].sort();

  return (
    <div className="space-y-2">
      {/* mode toggle */}
      <div className="flex overflow-hidden rounded-full border bg-card p-0.5">
        <button
          onClick={() => push({ mode: null, date: mode === "range" ? date : null, from: null, to: null })}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium sm:flex-none sm:px-4",
            mode === "day" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
          )}
        >
          <Sunrise className="size-3.5" /> Day vs previous
        </button>
        <button
          onClick={() => push({ mode: "range", date: null })}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium sm:flex-none sm:px-4",
            mode === "range" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
          )}
        >
          <CalendarRange className="size-3.5" /> Custom range
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {mode === "day" ? (
          <select
            value={date}
            onChange={(e) => push({ date: e.target.value })}
            className="h-9 rounded-full border bg-card px-3 text-[13px] font-medium outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            aria-label="Pick date"
          >
            {dates.slice(0, 30).map((d) => (
              <option key={d} value={d}>{fmtDateFull(d)}</option>
            ))}
          </select>
        ) : (
          <div className="flex max-w-full flex-wrap items-center gap-1.5 rounded-full border bg-card pl-3 pr-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">from</span>
            <select
              value={from}
              onChange={(e) => push({ from: e.target.value })}
              className="h-7 max-w-[42vw] rounded-md bg-card px-1 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              aria-label="Range start date"
            >
              {sorted.map((d) => (
                <option key={d} value={d}>{fmtDateFull(d)}</option>
              ))}
            </select>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">to</span>
            <select
              value={to}
              onChange={(e) => push({ to: e.target.value })}
              className="h-7 max-w-[42vw] rounded-md bg-card px-1 text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              aria-label="Range end date"
            >
              {sorted.map((d) => (
                <option key={d} value={d}>{fmtDateFull(d)}</option>
              ))}
            </select>
          </div>
        )}

        <div className="flex overflow-hidden rounded-full border">
          {[
            { v: "all", label: "All" },
            { v: "down", label: "▼ Drops" },
            { v: "up", label: "▲ Rises" },
          ].map((t) => (
            <button
              key={t.v}
              onClick={() => push({ dir: t.v === "all" ? null : t.v })}
              className={cn(
                "px-3 py-1.5 text-[13px] font-medium",
                dir === t.v ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-accent"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <select
          value={category}
          onChange={(e) => push({ category: e.target.value || null })}
          className="h-9 rounded-full border bg-card px-3 text-[13px] font-medium outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
          aria-label="Filter by category"
        >
          <option value="">All categories</option>
          {categories.map((cat) => (
            <option key={cat.slug} value={cat.slug}>{cat.emoji} {cat.name}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
