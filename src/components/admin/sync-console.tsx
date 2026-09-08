"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ListPlus, Loader2, Play, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { StatusBadge } from "@/components/site/shared";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useUrlState } from "@/hooks/use-url-state";
import { AdminListControls, useAdminSelection } from "@/components/admin/admin-list-controls";
import { AdminRecordDialog } from "@/components/admin/admin-record-dialog";

type Run = {
  id: string;
  shopId: string;
  shopName: string;
  countryFlag: string;
  trigger: string;
  status: string;
  adapter: string;
  mode: string;
  operation: "PRICE_REFRESH" | "CATALOG_DISCOVERY";
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
  itemsFound: number;
  itemsMatched: number;
  itemsUpdated: number;
  itemsNew: number;
  newProducts: number;
  errorsCount: number;
  message: string;
};

type LogRow = { id: string; level: string; message: string; createdAt: string };
type JobRow = { id: string; shopId: string; shopName: string; countryFlag: string; operation: string; trigger: string; status: string; attempts: number; maxAttempts: number; scheduledFor: string; createdAt: string; error: string | null };

export function SyncConsole({ shops }: { shops: { id: string; name: string; flag: string; syncEnabled: boolean }[] }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [selectedRun, setSelectedRun] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [editingRun, setEditingRun] = useState<Run | null>(null);
  const [filterShop, setFilterShop] = useUrlState("shopId", "", ["", ...shops.map((shop) => shop.id)]);
  const statuses = ["", "SUCCESS", "PARTIAL", "FAILED", "RUNNING"] as const;
  const [filterStatus, setFilterStatus] = useUrlState("status", "", statuses);
  const { toast } = useToast();
  const router = useRouter();
  const selection = useAdminSelection(runs.map((run) => run.id));

  const load = useCallback(async (runId?: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ take: "40" });
      if (filterShop) params.set("shopId", filterShop);
      if (filterStatus) params.set("status", filterStatus);
      if (runId) params.set("runId", runId);
      const res = await fetch(`/api/admin/sync?${params.toString()}`);
      const json = await res.json();
      setRuns(json.runs ?? []);
      setLogs(json.logs ?? []);
      setJobs(json.jobs ?? []);
      if (json.runs?.length) setSelectedRun(runId ?? json.runs[0].id);
    } finally {
      setLoading(false);
    }
  }, [filterShop, filterStatus]);

  useEffect(() => {
    load();
  }, [load]);

  const selectRun = (id: string) => {
    setSelectedRun(id);
    load(id);
  };

  const runAll = async (operation: "PRICE_REFRESH" | "CATALOG_DISCOVERY" = "PRICE_REFRESH") => {
    setRunning(true);
    try {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ operation }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast({
        title: `Queued ${json.results.length} shops`,
        description: json.results.map((r: { shopName: string; status: string }) => `${r.shopName}: ${r.status}`).join(" · ") || "No active shops",
      });
      load();
      router.refresh();
    } catch (e) {
      toast({ title: "Could not update prices", description: (e as Error).message, variant: "destructive" });
    } finally {
      setRunning(false);
    }
  };

  const runOne = async (shopId: string, shopName: string, operation: "PRICE_REFRESH" | "CATALOG_DISCOVERY" = "PRICE_REFRESH") => {
    setRunning(true);
    try {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shopId, operation }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      const r = json.results[0];
      toast({ title: `Queued ${shopName}`, description: `${r.status} — ${r.message}` });
      load(r.runId || undefined);
      router.refresh();
    } catch (e) {
      toast({ title: "Could not update prices", description: (e as Error).message, variant: "destructive" });
    } finally {
      setRunning(false);
    }
  };

  const refreshRates = async () => {
    setRunning(true);
    try {
      const res = await fetch("/api/admin/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ operation: "FX_REFRESH" }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast({ title: "Queued FX refresh", description: "A worker will store the next daily snapshot for cross-country comparisons." });
      load();
    } catch (e) { toast({ title: "Could not refresh rates", description: (e as Error).message, variant: "destructive" }); }
    finally { setRunning(false); }
  };
  const bulkRun = async () => {
    for (const id of selection.selectedIds) { const run = runs.find((item) => item.id === id); const shop = run && shops.find((item) => item.id === run.shopId); if (run && shop) await runOne(shop.id, shop.name, run.operation); }
    selection.clear();
  };

  const selected = runs.find((r) => r.id === selectedRun);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterShop}
            onChange={(e) => setFilterShop(e.target.value)}
            className="h-9 rounded-full border bg-card px-3 text-[13px] font-medium"
            aria-label="Filter by shop"
          >
            <option value="">All shops</option>
            {shops.map((s) => (
              <option key={s.id} value={s.id}>{s.flag} {s.name}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as (typeof statuses)[number])}
            className="h-9 rounded-full border bg-card px-3 text-[13px] font-medium"
            aria-label="Filter by status"
          >
            <option value="">Any status</option>
            {["SUCCESS", "PARTIAL", "FAILED", "RUNNING"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => runAll("CATALOG_DISCOVERY")} disabled={running} className="rounded-full">
          <ListPlus className="size-4" /> Discover catalogs
        </Button><Button variant="outline" onClick={refreshRates} disabled={running} className="rounded-full">Refresh conversion rates</Button><Button onClick={() => runAll("PRICE_REFRESH")} disabled={running} className="rounded-full">
          {running ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Update all shops now
        </Button></div>
      </div>
      <AdminListControls selectedCount={selection.selectedCount} totalCount={runs.length} allSelected={selection.allSelected} partiallySelected={selection.partiallySelected} onToggleAll={selection.toggleAll} onClear={selection.clear} actions={[{ value: "rerun", label: "Run selected shops" }]} onBulkAction={bulkRun} addLabel="Queue price refresh" onAdd={() => runAll("PRICE_REFRESH")} busy={running} />

      {jobs.some((job) => ["QUEUED", "RUNNING"].includes(job.status)) ? <div className="rounded-xl border bg-card p-3"><p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Worker queue</p><div className="mt-2 flex flex-wrap gap-2">{jobs.filter((job) => ["QUEUED", "RUNNING"].includes(job.status)).map((job) => <span key={job.id} className="rounded-full bg-muted px-2.5 py-1 text-xs">{job.countryFlag} {job.shopName} · {job.operation === "PRICE_REFRESH" ? "prices" : job.operation === "CATALOG_DISCOVERY" ? "catalog" : job.operation === "FX_REFRESH" ? "conversion rates" : job.operation.toLowerCase()} · {job.status.toLowerCase()} {job.attempts}/{job.maxAttempts}</span>)}</div></div> : null}

      {/* quick run strip */}
      <div className="flex flex-wrap gap-1.5">
        {shops.map((s) => (
          <button
            key={s.id}
            onClick={() => runOne(s.id, s.name)}
            disabled={running}
            className="flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs font-medium hover:bg-accent disabled:opacity-50"
          >
            <Play className="size-3 text-primary" /> {s.flag} {s.name}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        {/* runs table */}
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center justify-between border-b bg-muted/50 px-3 py-2">
            <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Run history</span>
            {loading ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" /> : null}
          </div>
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted/50 text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-2 py-2" />
                  <th className="px-3 py-2 font-medium">Shop</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">When</th>
                  <th className="px-3 py-2 font-medium text-right">Items / Updates</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => { selectRun(r.id); setEditingRun(r); }}
                    className={cn(
                      "cursor-pointer border-b last:border-0 hover:bg-accent/50",
                      selectedRun === r.id && "bg-accent"
                    )}
                  >
                    <td className="px-2 py-2.5"><input type="checkbox" checked={selection.isSelected(r.id)} onChange={(event) => { event.stopPropagation(); selection.toggle(r.id); }} aria-label={`Select run for ${r.shopName}`} className="size-4 rounded border" /></td>
                    <td className="px-3 py-2.5 font-medium">{r.countryFlag} {r.shopName}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={r.status} /></td>
                    <td className="px-3 py-2.5 text-[11px] text-muted-foreground">
                      {timeAgo(r.startedAt)}
                      <span className="block text-muted-foreground/60">{r.durationMs}ms · {r.trigger}</span>
                      <span className="block text-muted-foreground/60">{r.operation === "PRICE_REFRESH" ? "price refresh" : "catalog discovery"}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                      {r.itemsFound} / <span className="font-semibold text-foreground">{r.itemsUpdated}</span>
                      {r.newProducts ? <span className="block text-[10px] text-primary">{r.newProducts} new products</span> : null}
                    </td>
                    <td className="px-2 py-2.5"><ChevronDown className="size-3.5 text-muted-foreground" /></td>
                  </tr>
                ))}
                {!runs.length && !loading ? (
                  <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">No runs match the filter.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>

        {/* logs */}
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="border-b bg-muted/50 px-3 py-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                <ScrollText className="size-3.5" /> Run logs
              </span>
              {selected ? <StatusBadge status={selected.status} /> : null}
            </div>
            {selected ? (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {selected.countryFlag} {selected.shopName} · adapter {selected.adapter} ({selected.mode}) ·{" "}
                {new Date(selected.startedAt).toLocaleString("en-GB")}
              </p>
            ) : null}
          </div>
          <div className="max-h-[560px] overflow-y-auto p-3 font-mono text-[11px] leading-relaxed">
            {logs.map((l) => (
              <div
                key={l.id}
                className={cn(
                  "mb-1 rounded-md px-2 py-1",
                  l.level === "ERROR" && "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
                  l.level === "WARN" && "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
                  l.level === "INFO" && "bg-muted/60 text-foreground/80"
                )}
              >
                <span className="mr-1.5 font-bold opacity-60">
                  {new Date(l.createdAt).toLocaleTimeString("en-GB", { hour12: false })}
                </span>
                <span className="mr-1.5 font-bold">{l.level}</span>
                {l.message}
              </div>
            ))}
            {!logs.length ? <p className="py-6 text-center font-sans text-muted-foreground">Select a run to view its logs.</p> : null}
          </div>
        </div>
      </div>
      <AdminRecordDialog
        open={Boolean(editingRun)}
        onOpenChange={(open) => !open && setEditingRun(null)}
        title={editingRun ? `${editingRun.shopName} sync run` : "Sync run"}
        description="Inspect run details and rerun this shop if needed."
        value={(editingRun ?? {}) as unknown as Record<string, unknown>}
        fields={[{ key: "status", label: "Status", disabled: true }, { key: "trigger", label: "Trigger", disabled: true }, { key: "adapter", label: "Adapter", disabled: true }, { key: "mode", label: "Mode", disabled: true }, { key: "itemsFound", label: "Items found", type: "number", disabled: true }, { key: "itemsUpdated", label: "Items updated", type: "number", disabled: true }, { key: "errorsCount", label: "Errors", type: "number", disabled: true }, { key: "message", label: "Message", type: "textarea", disabled: true }]}
        footerActions={editingRun ? <Button type="button" onClick={() => { const shop = shops.find((item) => item.id === editingRun.shopId); if (shop) void runOne(shop.id, shop.name, editingRun.operation); }} disabled={running}>Queue this operation again</Button> : null}
      />
    </div>
  );
}
