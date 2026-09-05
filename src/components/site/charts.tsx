"use client";

import { useMemo, useState } from "react";
import {
  Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from "recharts";
import { fmtDate } from "@/lib/format";

type Point = { d: string; v: number };

export function IndexChart({
  series,
  height = 180,
  valueSuffix = "",
}: {
  series: Point[];
  height?: number;
  valueSuffix?: string;
}) {
  const data = useMemo(
    () => series.map((p) => ({ ...p, label: fmtDate(p.d) })),
    [series]
  );
  if (!data.length) return <div className="h-[180px] rounded-xl bg-muted/40" />;
  const down = data[data.length - 1].v <= data[0].v;
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="idxFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={down ? "var(--chart-1)" : "var(--chart-3)"} stopOpacity={0.28} />
              <stop offset="100%" stopColor={down ? "var(--chart-1)" : "var(--chart-3)"} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.12} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10 }}
            interval="preserveStartEnd"
            minTickGap={28}
            stroke="currentColor"
            opacity={0.5}
          />
          <YAxis
            domain={["auto", "auto"]}
            tick={{ fontSize: 10 }}
            stroke="currentColor"
            opacity={0.5}
            width={44}
            tickFormatter={(v: number) => `${Math.round(v)}${valueSuffix}`}
          />
          <Tooltip
            contentStyle={{ borderRadius: 10, border: "1px solid var(--border)", fontSize: 12, background: "var(--popover)" }}
            labelStyle={{ fontWeight: 600 }}
            formatter={(value: number | string) => [`${Number(value).toFixed(1)}${valueSuffix}`, "Index"]}
          />
          <Area type="monotone" dataKey="v" stroke={down ? "var(--chart-1)" : "var(--chart-3)"} strokeWidth={2} fill="url(#idxFill)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Product price history — provider lines + best line + community (dashed)
// ---------------------------------------------------------------------------
export type HistoryProvider = {
  id: string;
  name: string;
  color: string;
  series: Point[];
};

export function HistoryChart({
  providers,
  bestSeries,
  communitySeries,
  currencySymbol,
  height = 260,
}: {
  providers: HistoryProvider[];
  bestSeries: Point[];
  communitySeries: Point[];
  currencySymbol: string;
  height?: number;
}) {
  const [range, setRange] = useState<7 | 30 | "custom">(30);
  const [showCommunity, setShowCommunity] = useState(true);
  const [showBest, setShowBest] = useState(true);

  // all available days across every series (for the custom range pickers)
  const allDays = useMemo(() => {
    const s = new Set<string>();
    for (const p of providers) for (const pt of p.series) s.add(pt.d);
    for (const pt of bestSeries) s.add(pt.d);
    for (const pt of communitySeries) s.add(pt.d);
    return [...s].sort();
  }, [providers, bestSeries, communitySeries]);

  const [fromDay, setFromDay] = useState(allDays[0] ?? "");
  const [toDay, setToDay] = useState(allDays[allDays.length - 1] ?? "");

  const cut = (series: Point[]): Point[] => {
    if (range === 7) return series.slice(-7);
    if (range === 30) return series;
    // custom window (inclusive); fall back to full series if empty
    const inRange = series.filter((p) => p.d >= fromDay && p.d <= toDay);
    return inRange.length ? inRange : series;
  };

  const providersCut = providers.map((p) => ({ ...p, series: cut(p.series) }));
  const bestCut = cut(bestSeries);
  const communityCut = cut(communitySeries);

  // build unified rows keyed by day
  const rows = (() => {
    const daySet = new Set<string>();
    for (const p of providersCut) for (const pt of p.series) daySet.add(pt.d);
    if (showBest) for (const pt of bestCut) daySet.add(pt.d);
    if (showCommunity) for (const pt of communityCut) daySet.add(pt.d);
    const days = [...daySet].sort();
    const rowMap = new Map<string, Record<string, number | string>>();
    for (const d of days) rowMap.set(d, { label: fmtDate(d) });
    for (const p of providersCut) {
      for (const pt of p.series) (rowMap.get(pt.d) as Record<string, number | string>)[p.id] = pt.v;
    }
    if (showBest) {
      for (const pt of bestCut) (rowMap.get(pt.d) as Record<string, number | string>).__best = pt.v;
    }
    if (showCommunity) {
      for (const pt of communityCut) (rowMap.get(pt.d) as Record<string, number | string>).__community = pt.v;
    }
    return days.map((d) => rowMap.get(d));
  })();

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          {providers.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1">
              <span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: p.color }} />
              {p.name}
            </span>
          ))}
          {showBest ? (
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-0.5 w-4 bg-primary" /> Market best
            </span>
          ) : null}
          {showCommunity ? (
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-0.5 w-4 bg-amber-500" /> Community (mode)
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <button
            onClick={() => setShowCommunity((v) => !v)}
            className={`rounded-md px-2 py-1 text-[11px] font-medium ${showCommunity ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300" : "bg-muted text-muted-foreground"}`}
          >
            Community
          </button>
          <button
            onClick={() => setShowBest((v) => !v)}
            className={`rounded-md px-2 py-1 text-[11px] font-medium ${showBest ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" : "bg-muted text-muted-foreground"}`}
          >
            Best
          </button>
          <div className="ml-1 flex overflow-hidden rounded-md border">
            {([7, 30, "custom"] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-2 py-1 text-[11px] font-medium ${range === r ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-accent"}`}
              >
                {r === "custom" ? "Range" : `${r}d`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* custom date-range picker — any from → to window */}
      {range === "custom" ? (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">From</span>
          <select
            value={fromDay}
            onChange={(e) => setFromDay(e.target.value <= toDay ? e.target.value : fromDay)}
            className="h-7 rounded-md border bg-card px-1.5 text-[11px] font-medium"
            aria-label="Range start date"
          >
            {allDays.map((d) => (
              <option key={d} value={d}>{fmtDate(d)}</option>
            ))}
          </select>
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">→ to</span>
          <select
            value={toDay}
            onChange={(e) => setToDay(e.target.value >= fromDay ? e.target.value : toDay)}
            className="h-7 rounded-md border bg-card px-1.5 text-[11px] font-medium"
            aria-label="Range end date"
          >
            {allDays.map((d) => (
              <option key={d} value={d}>{fmtDate(d)}</option>
            ))}
          </select>
          <span className="ml-auto text-[10px] text-muted-foreground">
            {rows.length} days shown
          </span>
        </div>
      ) : null}
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: -8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.12} vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 10 }} minTickGap={24} stroke="currentColor" opacity={0.5} />
            <YAxis
              domain={["auto", "auto"]}
              tick={{ fontSize: 10 }}
              stroke="currentColor"
              opacity={0.5}
              width={52}
              tickFormatter={(v: number) => `${currencySymbol}${Math.round(v)}`}
            />
            <Tooltip
              contentStyle={{ borderRadius: 10, border: "1px solid var(--border)", fontSize: 12, background: "var(--popover)" }}
              labelStyle={{ fontWeight: 600 }}
              formatter={(value: number | string, name: string) => {
                const provider = providers.find((p) => p.id === name);
                const label =
                  name === "__best" ? "Market best" : name === "__community" ? "Community (mode)" : provider?.name ?? name;
                return [`${currencySymbol}${Number(value).toLocaleString()}`, label];
              }}
            />
            {providersCut.map((p) => (
              <Line
                key={p.id}
                type="monotone"
                dataKey={p.id}
                stroke={p.color}
                strokeWidth={1.8}
                dot={false}
                connectNulls
                isAnimationActive={false}
              />
            ))}
            {showBest ? (
              <Line type="monotone" dataKey="__best" stroke="var(--primary)" strokeWidth={2.4} dot={false} connectNulls isAnimationActive={false} />
            ) : null}
            {showCommunity ? (
              <Line
                type="monotone"
                dataKey="__community"
                stroke="var(--chart-5)"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={{ r: 2.5, fill: "var(--chart-5)" }}
                connectNulls
                isAnimationActive={false}
              />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Multi-series category trend lines
// ---------------------------------------------------------------------------
export function CategoryTrendChart({
  categories,
  height = 240,
}: {
  categories: { slug: string; name: string; emoji: string; series: Point[] }[];
  height?: number;
}) {
  const palette = [
    "var(--chart-1)",
    "var(--chart-3)",
    "var(--chart-2)",
    "var(--chart-6)",
    "var(--chart-4)",
    "var(--chart-5)",
    "var(--chart-7)",
    "var(--chart-8)",
  ];
  const rows = useMemo(() => {
    const daySet = new Set<string>();
    for (const c of categories) for (const pt of c.series) daySet.add(pt.d);
    const days = [...daySet].sort();
    const rowMap = new Map<string, Record<string, number | string>>();
    for (const d of days) rowMap.set(d, { label: fmtDate(d) });
    for (const c of categories) {
      for (const pt of c.series) (rowMap.get(pt.d) as Record<string, number | string>)[c.slug] = pt.v;
    }
    return days.map((d) => rowMap.get(d));
  }, [categories]);

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.12} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 10 }} minTickGap={24} stroke="currentColor" opacity={0.5} />
          <YAxis tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.5} width={40} tickFormatter={(v: number) => `${Math.round(v)}`} />
          <Tooltip
            contentStyle={{ borderRadius: 10, border: "1px solid var(--border)", fontSize: 12, background: "var(--popover)" }}
            labelStyle={{ fontWeight: 600 }}
            formatter={(value: number | string, name: string) => {
              const cat = categories.find((c) => c.slug === name);
              return [Number(value).toFixed(1), cat ? `${cat.emoji} ${cat.name}` : name];
            }}
          />
          {categories.map((c, i) => (
            <Line
              key={c.slug}
              type="monotone"
              dataKey={c.slug}
              stroke={palette[i % palette.length]}
              strokeWidth={1.8}
              dot={false}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shop price index lines
// ---------------------------------------------------------------------------
export function ShopTrendChart({
  shops,
  height = 240,
}: {
  shops: { name: string; color: string; series: Point[] }[];
  height?: number;
}) {
  const key = (name: string) => name.replace(/[^a-z0-9]/gi, "").toLowerCase();
  const rows = useMemo(() => {
    const daySet = new Set<string>();
    for (const s of shops) for (const pt of s.series) daySet.add(pt.d);
    const days = [...daySet].sort();
    const rowMap = new Map<string, Record<string, number | string>>();
    for (const d of days) rowMap.set(d, { label: fmtDate(d) });
    for (const s of shops) {
      const k = key(s.name);
      for (const pt of s.series) (rowMap.get(pt.d) as Record<string, number | string>)[k] = pt.v;
    }
    return days.map((d) => rowMap.get(d));
  }, [shops]);

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.12} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 10 }} minTickGap={24} stroke="currentColor" opacity={0.5} />
          <YAxis tick={{ fontSize: 10 }} stroke="currentColor" opacity={0.5} width={40} tickFormatter={(v: number) => `${Math.round(v)}`} />
          <Tooltip
            contentStyle={{ borderRadius: 10, border: "1px solid var(--border)", fontSize: 12, background: "var(--popover)" }}
            labelStyle={{ fontWeight: 600 }}
            formatter={(value: number | string, name: string) => {
              const shop = shops.find((s) => key(s.name) === name);
              return [Number(value).toFixed(1), shop?.name ?? name];
            }}
          />
          {shops.map((s) => (
            <Line
              key={s.name}
              type="monotone"
              dataKey={key(s.name)}
              stroke={s.color}
              strokeWidth={2}
              dot={false}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
