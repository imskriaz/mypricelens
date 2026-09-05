"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { CountryFlag } from "./country-flag";

type Snapshot = {
  country: { slug: string; name: string; flag: string; currencySymbol: string };
  fetchedAt: string;
  items: { slug: string; name: string; emoji: string; unit: string; price: number | null; shop: string | null }[];
};

export function OfflineSnapshot() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const country = window.localStorage.getItem("pricelens:last-country") ?? "bd";
    fetch(`/api/offline/snapshot?country=${encodeURIComponent(country)}`)
      .then((response) => response.ok ? response.json() : null)
      .then((value) => setSnapshot(value))
      .catch(() => setSnapshot(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-xs text-muted-foreground" aria-live="polite">Loading saved prices…</p>;
  if (!snapshot?.items.length) {
    return <p className="max-w-md text-xs text-muted-foreground" aria-live="polite">No public price snapshot is saved yet. Reconnect once, then MyPriceLens will keep a safe offline copy.</p>;
  }

  return (
    <section className="w-full max-w-2xl rounded-2xl border bg-card p-4 text-left" aria-labelledby="saved-prices-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="saved-prices-title" className="flex items-center gap-2 font-bold"><CountryFlag flag={snapshot.country.flag} slug={snapshot.country.slug} /> Saved {snapshot.country.name} prices</h2>
        <span className="text-[11px] text-muted-foreground">
          Saved {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(snapshot.fetchedAt))}
        </span>
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {snapshot.items.map((item) => (
          <li key={item.slug} className="flex min-w-0 items-center gap-2 rounded-xl bg-muted/40 px-3 py-2">
            <span aria-hidden="true">{item.emoji}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{item.name}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{item.shop ?? "No current shop"} · {item.unit}</span>
            </span>
            <span className="shrink-0 text-sm font-bold tabular-nums">
              {item.price == null ? "—" : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(item.price).replace(/^/, snapshot.country.currencySymbol)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RetryOnlineLink() {
  return (
    <a href="/" className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring">
      <RefreshCw className="size-4" aria-hidden="true" /> Try again
    </a>
  );
}
