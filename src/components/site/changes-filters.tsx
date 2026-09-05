"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownRight, ArrowUpRight, CalendarDays, CalendarRange, Minus, Sunrise } from "lucide-react";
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
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-2 shadow-sm">
      <select
        value={category}
        onChange={(e) => push({ category: e.target.value || null })}
        className="h-9 min-w-36 max-w-full rounded-full border bg-background px-3 text-[12px] font-medium outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        aria-label="Filter by category"
      >
        <option value="">All categories</option>
        {categories.map((cat) => (
          <option key={cat.slug} value={cat.slug}>{cat.emoji} {cat.name}</option>
        ))}
      </select>

      <div className="flex overflow-hidden rounded-full border bg-background p-0.5" role="group" aria-label="Comparison mode">
        <button
          type="button"
          onClick={() => push({ mode: null, date: mode === "range" ? date : null, from: null, to: null })}
          className={cn(
            "flex items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold",
            mode === "day" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
          )}
          aria-pressed={mode === "day"}
        >
          <Sunrise className="size-3.5" /> Day
        </button>
        <button
          type="button"
          onClick={() => push({ mode: "range", date: null })}
          className={cn(
            "flex items-center justify-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold",
            mode === "range" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
          )}
          aria-pressed={mode === "range"}
        >
          <CalendarRange className="size-3.5" /> Range
        </button>
      </div>

      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        <CalendarDays className="ml-1 size-3.5 shrink-0 text-primary" aria-hidden />
        {mode === "day" ? (
          <select
            value={date}
            onChange={(e) => push({ date: e.target.value })}
            className="h-9 min-w-40 max-w-full rounded-full border bg-background px-3 text-[12px] font-medium outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            aria-label="Pick date"
          >
            {dates.slice(0, 30).map((d) => (
              <option key={d} value={d}>{fmtDateFull(d)}</option>
            ))}
          </select>
        ) : (
          <div className="flex max-w-full flex-wrap items-center gap-1 rounded-full border bg-background pl-2.5 pr-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">from</span>
            <select
              value={from}
              onChange={(e) => push({ from: e.target.value })}
              className="h-7 max-w-[34vw] rounded-md bg-background px-1 text-[12px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              aria-label="Range start date"
            >
              {sorted.map((d) => (
                <option key={d} value={d}>{fmtDateFull(d)}</option>
              ))}
            </select>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">to</span>
            <select
              value={to}
              onChange={(e) => push({ to: e.target.value })}
              className="h-7 max-w-[34vw] rounded-md bg-background px-1 text-[12px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              aria-label="Range end date"
            >
              {sorted.map((d) => (
                <option key={d} value={d}>{fmtDateFull(d)}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="ml-auto flex shrink-0 overflow-hidden rounded-full border bg-background" role="group" aria-label="Price direction">
        {[
          { v: "all", label: "All", icon: Minus },
          { v: "down", label: "Drops", icon: ArrowDownRight },
          { v: "up", label: "Rises", icon: ArrowUpRight },
        ].map(({ v, label, icon: Icon }) => (
          <button
            key={v}
            type="button"
            onClick={() => push({ dir: v === "all" ? null : v })}
            aria-label={label}
            aria-pressed={dir === v}
            className={cn(
              "flex size-9 items-center justify-center gap-1 text-[11px] font-semibold sm:w-auto sm:px-2.5",
              dir === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
            )}
          >
            <Icon className="size-3.5" /> <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
