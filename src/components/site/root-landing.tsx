"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BarChart3, Database, Gauge, Users } from "lucide-react";
import { CountryFlag } from "./country-flag";

type Props = {
  country: { slug: string; name: string; flag: string };
  stats: { products: number; shops: number; reports30: number };
  priceIndex: number | null;
};

export function RootLanding({ country, stats, priceIndex }: Props) {
  const router = useRouter();
  const [seconds, setSeconds] = useState(10);

  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (seconds === 0) router.replace(`/${country.slug}`);
  }, [country.slug, router, seconds]);

  return (
    <div className="mx-auto flex min-h-[62vh] w-full max-w-3xl flex-col justify-center py-10">
      <section className="rounded-3xl border bg-card p-6 shadow-sm sm:p-8" aria-live="polite">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">MyPriceLens</p>
        <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
          Redirecting to {country.name} <CountryFlag flag={country.flag} slug={country.slug} className="size-6" />
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Taking you to the market view for your location in {seconds} second{seconds === 1 ? "" : "s"}.
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div data-root-summary-card className="rounded-2xl border bg-background p-4">
            <Database className="size-4 text-primary" aria-hidden />
            <p className="mt-3 text-2xl font-bold tabular-nums">{stats.products.toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">tracked products</p>
          </div>
          <div data-root-summary-card className="rounded-2xl border bg-background p-4">
            <BarChart3 className="size-4 text-primary" aria-hidden />
            <p className="mt-3 text-2xl font-bold tabular-nums">{stats.shops.toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">provider shops</p>
          </div>
          <div data-root-summary-card className="rounded-2xl border bg-background p-4">
            <Gauge className="size-4 text-primary" aria-hidden />
            <p className="mt-3 text-2xl font-bold tabular-nums">{priceIndex == null ? "—" : priceIndex.toFixed(1)}</p>
            <p className="text-xs text-muted-foreground">live market price index</p>
          </div>
          <div data-root-summary-card className="rounded-2xl border bg-background p-4">
            <Users className="size-4 text-primary" aria-hidden />
            <p className="mt-3 text-2xl font-bold tabular-nums">{stats.reports30.toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">community reports · 30 days</p>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link href={`/${country.slug}`} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90">
            Open {country.name} market <ArrowRight className="size-4" aria-hidden />
          </Link>
          <span className="text-xs text-muted-foreground">Country summary ready</span>
        </div>
      </section>
    </div>
  );
}
