import Link from "next/link";
import {
  Boxes, Database, Globe2, Inbox, LineChart, Store, Users2, Zap, ArrowRight, RefreshCw,
} from "lucide-react";
import { getAdminOverview } from "@/lib/market";
import { RunSyncButton } from "@/components/admin/run-sync-button";
import { StatusBadge } from "@/components/site/shared";
import { timeAgo } from "@/lib/format";

export default async function AdminDashboard() {
  const data = await getAdminOverview();
  const { counts } = data;

  const kpis = [
    { label: "Countries", value: counts.countries, icon: <Globe2 className="size-3.5" />, href: "/admin/shops" },
    { label: "Shops", value: counts.shops, icon: <Store className="size-3.5" />, hint: `${counts.shopsPending} pending`, href: "/admin/shops" },
    { label: "Products", value: counts.products, icon: <Boxes className="size-3.5" />, hint: `${counts.productsCommunity} community`, href: "/admin/products" },
    { label: "Price records", value: counts.records.toLocaleString(), icon: <Database className="size-3.5" />, href: "/admin/sync" },
    { label: "Community reports", value: counts.reports, icon: <Users2 className="size-3.5" />, href: "/admin/products" },
    { label: "Pending sources", value: counts.submissionsPending, icon: <Inbox className="size-3.5" />, hint: "awaiting review", href: "/admin/sources" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold tracking-tight">Global dashboard</h1>
          <p className="text-xs text-muted-foreground">All countries · provider sync engine · community intake</p>
        </div>
        <RunSyncButton all />
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className="rounded-xl border bg-card p-3 transition-shadow hover:shadow-md">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {k.icon} {k.label}
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">{k.value}</div>
            {k.hint ? <div className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">{k.hint}</div> : null}
          </Link>
        ))}
      </div>

      {/* sync health */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
            <Zap className="size-4 text-primary" /> Sync health per shop
          </h2>
          <Link href="/admin/sync" className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
            Full run history <ArrowRight className="size-3" />
          </Link>
        </div>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="px-3 py-2 font-medium">Shop</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Mode</th>
                <th className="px-3 py-2 font-medium">Last run</th>
                <th className="px-3 py-2 font-medium">Last result</th>
                <th className="px-3 py-2 font-medium">7d</th>
                <th className="px-3 py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.syncHealth.map((s) => (
                <tr key={s.shopId} className="border-b last:border-0">
                  <td className="px-3 py-2.5 font-medium">{s.countryFlag} {s.shopName}</td>
                  <td className="px-3 py-2.5"><StatusBadge status={s.status} /></td>
                  <td className="px-3 py-2.5 text-muted-foreground">{s.mode}</td>
                  <td className="px-3 py-2.5 text-muted-foreground">{s.lastSyncAt ? timeAgo(s.lastSyncAt) : "never"}</td>
                  <td className="px-3 py-2.5"><StatusBadge status={s.lastSyncStatus ?? "—"} /></td>
                  <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                    {s.successRate7d != null ? `${s.successRate7d}% · ${s.runs7d} runs` : "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {s.syncEnabled && s.status === "ACTIVE" ? (
                      <RunSyncButton shopId={s.shopId} shopName={s.shopName} />
                    ) : (
                      <span className="text-[11px] text-muted-foreground">paused</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* recent runs */}
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
            <RefreshCw className="size-4 text-primary" /> Recent runs
          </h2>
          <div className="rounded-xl border bg-card">
            <ul className="divide-y">
              {data.recentRuns.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{r.countryFlag} {r.shopName}</span>
                    <span className="block text-[11px] text-muted-foreground">
                      {r.trigger} · {timeAgo(r.startedAt)} · {r.durationMs}ms
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums text-muted-foreground">{r.itemsUpdated} upd</span>
                    <StatusBadge status={r.status} />
                  </span>
                </li>
              ))}
            </ul>
            <Link href="/admin/sync" className="flex items-center justify-center gap-1 border-t py-2 text-xs font-semibold text-primary hover:bg-accent">
              View all runs & logs <ArrowRight className="size-3" />
            </Link>
          </div>
        </section>

        {/* recent submissions */}
        <section>
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
            <Inbox className="size-4 text-primary" /> Latest source submissions
          </h2>
          <div className="rounded-xl border bg-card">
            <ul className="divide-y">
              {data.recentSubmissions.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{s.countryFlag} {s.siteName}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {s.submitterName} · {timeAgo(s.createdAt)}
                    </span>
                  </span>
                  <StatusBadge status={s.status} />
                </li>
              ))}
            </ul>
            <Link href="/admin/sources" className="flex items-center justify-center gap-1 border-t py-2 text-xs font-semibold text-primary hover:bg-accent">
              Review submissions <ArrowRight className="size-3" />
            </Link>
          </div>
        </section>
      </div>

      {/* data policy card */}
      <section className="rounded-xl border bg-card p-4">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          <LineChart className="size-4 text-primary" /> Data policy ( enforced by schema )
        </h2>
        <div className="mt-2 grid gap-2 text-xs leading-relaxed text-muted-foreground sm:grid-cols-2">
          <p>
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">Provider snapshots</span> live in
            <code className="mx-1 rounded bg-muted px-1">PriceRecord</code>. Only fresh live sync, partner API, and
            reviewed manual records are published; seed and simulation records stay out of marketplace calculations.
          </p>
          <p>
            <span className="font-semibold text-amber-600 dark:text-amber-400">Community reports</span> live in
            <code className="mx-1 rounded bg-muted px-1">UserReport</code> (per user, timestamped). Consensus = most
            frequent value over the window. Never blended with auto prices.
          </p>
          <p>
            <span className="font-semibold">Deterministic matching</span>: every shop item is matched to the canonical
            catalog by <code className="mx-1 rounded bg-muted px-1">matchKey</code> (normalized brand+name+unit) —
            one physical product, one row, no duplicates across shops.
          </p>
          <p>
            <span className="font-semibold">PostgreSQL-backed</span>: schema changes are versioned as Prisma migrations
            and applied during deployment.
          </p>
        </div>
      </section>
    </div>
  );
}
