// Formatting helpers used across the UI — multi-currency aware

export type CountryMeta = {
  slug: string;
  name: string;
  code: string;
  currency: string;
  currencySymbol: string;
  flag: string;
};

export function fmtMoney(
  n: number | null | undefined,
  country: Pick<CountryMeta, "currencySymbol"> | null | undefined,
  decimals = 0
): string {
  if (n == null || !isFinite(n)) return "—";
  const rounded = decimals ? n : Math.round(n);
  const sym = country?.currencySymbol ?? "৳";
  return `${sym}${rounded.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function fmtPct(n: number | null | undefined, decimals = 1): string {
  if (n == null || !isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(decimals)}%`;
}

export function fmtDate(dateStr: string | Date): string {
  const d = typeof dateStr === "string" ? new Date(dateStr + (dateStr.length === 10 ? "T00:00:00Z" : "")) : dateStr;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function fmtDateFull(dateStr: string | Date): string {
  const d = typeof dateStr === "string" ? new Date(dateStr + (dateStr.length === 10 ? "T00:00:00Z" : "")) : dateStr;
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function fmtTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function timeAgo(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const s = Math.max(1, Math.floor((Date.now() - d.getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// For buyers: price going DOWN is good (green), UP is bad (rose)
export function changeTone(n: number | null | undefined): "down" | "up" | "flat" {
  if (n == null || !isFinite(n)) return "flat";
  if (n < -0.05) return "down";
  if (n > 0.05) return "up";
  return "flat";
}

export function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function todayKey(): string {
  return dayKey(new Date());
}

export function dayFromKey(key: string): Date {
  return new Date(key + "T00:00:00Z");
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x;
}
