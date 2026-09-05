// Shared server-safe presentational primitives (no client JS)
import { cn } from "@/lib/utils";
import { changeTone, fmtMoney, fmtPct } from "@/lib/format";

// ---------------------------------------------------------------------------
// Safe pct formatter for nullable trend values
// ---------------------------------------------------------------------------
export function fmtPctSafe(n: number | null | undefined, decimals = 1): string {
  if (n == null || !isFinite(n)) return "—";
  return `${n > 0 ? "+" : ""}${n.toFixed(decimals)}%`;
}

// ---------------------------------------------------------------------------
// Sparkline — tiny hand-rolled SVG, no dependencies
// ---------------------------------------------------------------------------
export function Sparkline({
  data,
  className,
  width = 64,
  height = 24,
  tone,
}: {
  data: { d: string; v: number }[];
  className?: string;
  width?: number;
  height?: number;
  tone?: "down" | "up" | "flat";
}) {
  if (!data || data.length < 2) {
    return <div className={cn("h-6 w-16 rounded bg-muted/60", className)} aria-hidden />;
  }
  const vals = data.map((p) => p.v);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const range = max - min || 1;
  const stroke =
    tone === "up" ? "var(--chart-3)" : tone === "down" ? "var(--chart-1)" : "currentColor";
  const points = data
    .map((p, i) => {
      const x = (i / (data.length - 1)) * (width - 2) + 1;
      const y = height - 2 - ((p.v - min) / range) * (height - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("text-muted-foreground/70", className)}
      aria-hidden
    >
      <polyline points={points} fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// DeltaBadge — price change pill (green when price drops, rose when rising)
// ---------------------------------------------------------------------------
export function DeltaBadge({
  pct,
  abs,
  currency,
  size = "sm",
  className,
}: {
  pct: number | null;
  abs?: number | null;
  currency?: { currencySymbol: string } | null;
  size?: "sm" | "md";
  className?: string;
}) {
  const tone = changeTone(pct);
  const label =
    pct == null
      ? "—"
      : `${pct > 0 ? "▲" : pct < 0 ? "▼" : "＝"} ${fmtPct(pct)}${abs != null && abs !== 0 ? ` · ${abs > 0 ? "+" : "−"}${fmtMoney(Math.abs(abs), currency)}` : ""}`;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full font-medium tabular-nums whitespace-nowrap",
        size === "sm" ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-1 text-xs",
        tone === "down" && "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
        tone === "up" && "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
        tone === "flat" && "bg-muted text-muted-foreground",
        className
      )}
    >
      {label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// ShopDot — colored brand dot
// ---------------------------------------------------------------------------
export function ShopDot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
      style={{ backgroundColor: color }}
      aria-hidden
    />
  );
}

// ---------------------------------------------------------------------------
// SourceBadge — PROVIDER vs COMMUNITY label — the two never mix
// ---------------------------------------------------------------------------
export function SourceBadge({ kind, className }: { kind: "PROVIDER" | "COMMUNITY"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        kind === "PROVIDER"
          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
          : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
        className
      )}
    >
      {kind === "PROVIDER" ? "🏪 Provider" : "👥 Community"}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Section header
// ---------------------------------------------------------------------------
export function SectionHeader({
  title,
  subtitle,
  icon,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-end justify-between gap-x-3 gap-y-1", className)}>
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight sm:text-lg">
          {icon}
          {title}
        </h2>
        {subtitle ? <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Stat tile
// ---------------------------------------------------------------------------
export function StatTile({
  label,
  value,
  hint,
  icon,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border bg-card p-3", className)}>
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
        {icon}
        {label}
      </div>
      <div className="mt-1 text-xl font-bold tabular-nums tracking-tight sm:text-2xl">{value}</div>
      {hint ? <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Product emoji tile
// ---------------------------------------------------------------------------
export function EmojiTile({
  emoji,
  size = "md",
  className,
}: {
  emoji: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 select-none items-center justify-center rounded-lg bg-gradient-to-br from-emerald-100/80 to-amber-100/60 dark:from-emerald-950/50 dark:to-amber-950/40",
        size === "sm" && "size-9 text-lg",
        size === "md" && "size-11 text-xl",
        size === "lg" && "size-16 text-3xl sm:size-20 sm:text-4xl",
        className
      )}
    >
      {emoji}
    </span>
  );
}

// ---------------------------------------------------------------------------
// TrustBadge — community reporter reliability level (see getReporterTrust)
// ---------------------------------------------------------------------------
export function TrustBadge({ level, className }: { level: string | null; className?: string }) {
  if (!level || level === "NEW") return null; // new reporters get no badge (no noise)
  const map: Record<string, string> = {
    ACTIVE: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    TRUSTED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
    TOP: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
  };
  const label = level === "TOP" ? "top reporter" : level === "TRUSTED" ? "trusted reporter" : "active reporter";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide",
        map[level] ?? "bg-muted text-muted-foreground",
        className
      )}
      title={`Community trust level: ${level} — based on report volume and agreement with consensus`}
    >
      {level === "TOP" ? "★" : "✓"} {label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Status badge (admin)
// ---------------------------------------------------------------------------
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const map: Record<string, string> = {
    ACTIVE: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
    PENDING: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
    REJECTED: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
    HIDDEN: "bg-muted text-muted-foreground",
    PAUSED: "bg-muted text-muted-foreground",
    SUCCESS: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
    PARTIAL: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
    FAILED: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
    RUNNING: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    APPROVED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
        map[status] ?? "bg-muted text-muted-foreground",
        className
      )}
    >
      {status}
    </span>
  );
}
