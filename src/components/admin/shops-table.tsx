"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { StatusBadge } from "@/components/site/shared";
import { timeAgo } from "@/lib/format";

export type ShopRow = {
  id: string;
  name: string;
  website: string;
  color: string;
  flag: string;
  countryName: string;
  siteCategory: string;
  status: string;
  syncEnabled: boolean;
  adapterMode: string;
  adapterKey: string;
  syncIntervalHours: number;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  listings: number;
  fromSubmission: boolean;
};

export function ShopsTable({ shops }: { shops: ShopRow[] }) {
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);

  const patch = async (id: string, data: Record<string, unknown>) => {
    setBusy(id);
    try {
      const res = await fetch(`/api/admin/shops/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast({ title: "Shop updated" });
      router.refresh();
    } catch (e) {
      toast({ title: "Update failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const runSync = async (id: string, name: string) => {
    setSyncing(id);
    try {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shopId: id }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      const r = json.results[0];
      toast({ title: `Synced ${name}`, description: `${r.status} — ${r.message}` });
      router.refresh();
    } catch (e) {
      toast({ title: "Sync failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setSyncing(null);
    }
  };

  return (
    <div className="space-y-2">
      {shops.map((s) => (
        <div key={s.id} className="rounded-xl border bg-card p-3">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
              style={{ backgroundColor: s.color }}
            >
              {s.name.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <a href={s.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm font-semibold hover:text-primary">
                  {s.flag} {s.name} <ExternalLink className="size-3 text-muted-foreground" />
                </a>
                <StatusBadge status={s.status} />
                {s.fromSubmission ? (
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary">from public intake</span>
                ) : null}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {s.countryName} · {s.siteCategory} · adapter <code className="rounded bg-muted px-1">{s.adapterKey}</code> · {s.listings} listings ·{" "}
                {s.lastSyncAt ? `last sync ${timeAgo(s.lastSyncAt)} (${s.lastSyncStatus ?? "—"})` : "never synced"}
              </p>
              {s.adapterMode === "simulation" ? (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  Private test mode · prices, stock changes, catalog rows, and alerts are not published
                </p>
              ) : !s.syncEnabled ? (
                <p className="text-[11px] font-medium text-muted-foreground">Live publishing locked until a reviewed mapping is saved</p>
              ) : null}
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 text-xs sm:w-auto">
              <label className="flex items-center gap-1.5">
                <Switch
                  checked={s.syncEnabled}
                  disabled={busy === s.id}
                  onCheckedChange={(v) => patch(s.id, { syncEnabled: v })}
                  aria-label={`Toggle sync for ${s.name}`}
                />
                sync
              </label>
              <select
                value={s.status}
                disabled={busy === s.id}
                onChange={(e) => patch(s.id, { status: e.target.value })}
                className="h-8 rounded-lg border bg-background px-2 text-xs font-medium"
                aria-label={`Status for ${s.name}`}
              >
                {["ACTIVE", "PENDING", "PAUSED", "REJECTED"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
              <select
                value={s.adapterMode}
                disabled={busy === s.id}
                onChange={(e) => patch(s.id, { adapterMode: e.target.value })}
                className="h-8 rounded-lg border bg-background px-2 text-xs font-medium"
                aria-label={`Adapter mode for ${s.name}`}
              >
                <option value="simulation">Simulation (private test)</option>
                <option value="live">Live (published)</option>
              </select>
              <input
                type="number"
                min={1}
                max={168}
                defaultValue={s.syncIntervalHours}
                disabled={busy === s.id}
                onBlur={(e) => {
                  const v = Number(e.target.value);
                  if (v !== s.syncIntervalHours) patch(s.id, { syncIntervalHours: v });
                }}
                className="h-8 w-16 rounded-lg border bg-background px-2 text-xs tabular-nums"
                aria-label={`Sync interval hours for ${s.name}`}
                title="Sync interval (hours)"
              />
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                disabled={syncing === s.id}
                onClick={() => runSync(s.id, s.name)}
              >
                {syncing === s.id ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Sync
              </Button>
            </div>
          </div>
        </div>
      ))}
      {!shops.length ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No shops.</p> : null}
    </div>
  );
}
