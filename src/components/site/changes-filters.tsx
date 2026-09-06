"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownRight, ArrowUpRight, CalendarDays, ChevronDown, Minus } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [rangeAnchor, setRangeAnchor] = useState<Date | undefined>();

  const dateFromKey = (key: string) => {
    const [year, month, day] = key.split("-").map(Number);
    return new Date(year, month - 1, day);
  };

  const keyFromDate = (value: Date) => {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const selectedRange: DateRange = {
    from: dateFromKey(mode === "range" ? from : date),
    to: mode === "range" ? dateFromKey(to) : undefined,
  };
  const [draftRange, setDraftRange] = useState<DateRange | undefined>(selectedRange);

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
  const availableDates = new Set(dates);
  const firstAvailable = sorted[0] ? dateFromKey(sorted[0]) : undefined;
  const lastAvailable = sorted.at(-1) ? dateFromKey(sorted.at(-1)!) : undefined;
  const dateLabel = mode === "range"
    ? `${fmtDateFull(from)} – ${fmtDateFull(to)}`
    : fmtDateFull(date);

  const applyDateSelection = () => {
    if (!draftRange?.from) return;
    const start = keyFromDate(draftRange.from);
    const end = draftRange.to ? keyFromDate(draftRange.to) : undefined;

    if (end && end !== start) {
      push({ mode: "range", date: null, from: start, to: end });
    } else {
      push({ mode: null, date: start, from: null, to: null });
    }
    setCalendarOpen(false);
  };

  const handleDayClick = (candidate: Date) => {
    if (!rangeAnchor) {
      setRangeAnchor(candidate);
      setDraftRange({ from: candidate });
      return;
    }

    const anchorKey = keyFromDate(rangeAnchor);
    const candidateKey = keyFromDate(candidate);
    if (anchorKey === candidateKey) {
      setDraftRange({ from: candidate });
    } else {
      setDraftRange(
        anchorKey < candidateKey
          ? { from: rangeAnchor, to: candidate }
          : { from: candidate, to: rangeAnchor },
      );
    }
    setRangeAnchor(undefined);
  };

  return (
    <div className="pl-scroll flex flex-nowrap items-center gap-2 overflow-x-auto rounded-2xl border bg-card p-2 shadow-sm">
      <select
        value={category}
        onChange={(e) => push({ category: e.target.value || null })}
        className="h-9 min-w-36 shrink-0 rounded-full border bg-background px-3 text-[12px] font-medium outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
        aria-label="Filter by category"
      >
        <option value="">All categories</option>
        {categories.map((cat) => (
          <option key={cat.slug} value={cat.slug}>{cat.emoji} {cat.name}</option>
        ))}
      </select>

      <Popover
        open={calendarOpen}
        onOpenChange={(open) => {
          setCalendarOpen(open);
          if (open) {
            setDraftRange(selectedRange);
            setRangeAnchor(undefined);
          }
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            className="flex h-9 min-w-52 flex-1 items-center gap-2 rounded-full border bg-background px-3 text-left text-[12px] font-medium outline-none hover:bg-accent focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
            aria-label={`Choose date or date range. Current selection: ${dateLabel}`}
          >
            <CalendarDays className="size-3.5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{dateLabel}</span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto max-w-[calc(100vw-2rem)] p-0">
          <Calendar
            mode="range"
            selected={draftRange}
            onDayClick={handleDayClick}
            defaultMonth={draftRange?.to ?? draftRange?.from ?? lastAvailable}
            startMonth={firstAvailable}
            endMonth={lastAvailable}
            disabled={(candidate) => !availableDates.has(keyFromDate(candidate))}
            aria-label="Choose one date or a date range"
          />
          <div className="flex items-center justify-between gap-3 border-t p-3">
            <span className="text-[11px] text-muted-foreground">
              {draftRange?.from && draftRange.to && keyFromDate(draftRange.from) !== keyFromDate(draftRange.to)
                ? "Date range"
                : "Single date"}
            </span>
            <button
              type="button"
              onClick={applyDateSelection}
              disabled={!draftRange?.from}
              className="h-8 rounded-full bg-primary px-3 text-[11px] font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
            >
              Apply
            </button>
          </div>
        </PopoverContent>
      </Popover>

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
