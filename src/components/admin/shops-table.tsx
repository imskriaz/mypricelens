"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { StatusBadge } from "@/components/site/shared";
import { timeAgo } from "@/lib/format";
import { Checkbox } from "@/components/ui/checkbox";
import { AdminListControls, useAdminSelection } from "@/components/admin/admin-list-controls";
import { AdminRecordDialog, type AdminRecordField } from "@/components/admin/admin-record-dialog";

export type ShopRow = {
  id: string;
  countryId: string;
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
  const [editing, setEditing] = useState<ShopRow | "new" | null>(null);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [filter, setFilter] = useState("");
  const visibleShops = useMemo(() => shops.filter((shop) => !filter || shop.status === filter || shop.countryName === filter), [shops, filter]);
  const selection = useAdminSelection(visibleShops.map((shop) => shop.id));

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
      toast({ title: "Could not update prices", description: (e as Error).message, variant: "destructive" });
    } finally {
      setSyncing(null);
    }
  };
  const save = async () => { setBusy("dialog"); try { const target = editing === "new" ? "/api/admin/shops" : `/api/admin/shops/${editing?.id}`; const res = await fetch(target, { method: editing === "new" ? "POST" : "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) }); const json = await res.json(); if (!res.ok) throw new Error(json.error ?? "Save failed"); toast({ title: editing === "new" ? "Shop added" : "Shop updated" }); setEditing(null); router.refresh(); } catch (error) { toast({ title: "Could not save shop", description: (error as Error).message, variant: "destructive" }); } finally { setBusy(null); } };
  const bulk = async (status: string) => { setBusy("bulk"); for (const id of selection.selectedIds) await patch(id, { status }); selection.clear(); setBusy(null); };
  const fields: AdminRecordField<Record<string, unknown>>[] = [
    { key: "name", label: "Name" }, { key: "website", label: "Website", type: "url" }, { key: "tagline", label: "Tagline" }, { key: "color", label: "Brand color" }, { key: "siteCategory", label: "Category" }, { key: "status", label: "Status", type: "select", options: ["ACTIVE", "PENDING", "PAUSED", "REJECTED"].map((value) => ({ value, label: value })) }, { key: "adapterMode", label: "Publishing mode", type: "select", options: [{ value: "simulation", label: "Private test" }, { value: "live", label: "Live" }] }, { key: "syncEnabled", label: "Updates enabled", type: "checkbox" }, { key: "syncIntervalHours", label: "Update interval (hours)", type: "number" }, { key: "scheduleTimezone", label: "Timezone" }, { key: "scheduleWindowStart", label: "Window start" }, { key: "scheduleWindowEnd", label: "Window end" }, { key: "deliveryMode", label: "Delivery mode" }, { key: "deliveryAmount", label: "Delivery amount", type: "number" }, { key: "deliveryNote", label: "Delivery note", type: "textarea" },
  ];

  return (
    <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter by status or country" className="h-8 rounded-md border bg-background px-3 text-xs" aria-label="Filter shops" /><span className="text-xs text-muted-foreground">{visibleShops.length} of {shops.length} shops</span></div><AdminListControls selectedCount={selection.selectedCount} totalCount={visibleShops.length} allSelected={selection.allSelected} partiallySelected={selection.partiallySelected} onToggleAll={selection.toggleAll} onClear={selection.clear} busy={busy !== null} actions={[{ value: "ACTIVE", label: "Set active" }, { value: "PAUSED", label: "Pause", destructive: true }, { value: "REJECTED", label: "Reject", destructive: true }]} onBulkAction={bulk} addLabel="Add shop" onAdd={() => { setEditing("new"); setDraft({ countryId: shops[0]?.countryId ?? "", name: "", website: "https://", tagline: "", color: "#0f766e", siteCategory: "grocery", status: "PENDING", adapterMode: "simulation", syncEnabled: false, syncIntervalHours: 24, scheduleTimezone: "Asia/Dhaka", scheduleWindowStart: "00:00", scheduleWindowEnd: "23:59", deliveryMode: "FIXED", deliveryAmount: 0, deliveryNote: "" }); }} />
      {visibleShops.map((s) => (
        <div key={s.id} onClick={() => { setEditing(s); setDraft({ ...s }); }} className="cursor-pointer rounded-xl border bg-card p-3">
          <div className="flex flex-wrap items-center gap-3">
            <span onClick={(event) => event.stopPropagation()} className="mr-1"><Checkbox checked={selection.isSelected(s.id)} onCheckedChange={() => selection.toggle(s.id)} aria-label={`Select ${s.name}`} /></span><span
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
                {s.countryName} · {s.siteCategory === "grocery" ? "market" : s.siteCategory} · connection <code className="rounded bg-muted px-1">{s.adapterKey}</code> · {s.listings} listings ·{" "}
                {s.lastSyncAt ? `last updated ${timeAgo(s.lastSyncAt)} (${s.lastSyncStatus ?? "—"})` : "No updates yet"}
              </p>
              {s.adapterMode === "simulation" ? (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  Private test mode · sample prices stay unpublished and no alerts are sent
                </p>
              ) : !s.syncEnabled ? (
                <p className="text-[11px] font-medium text-muted-foreground">Publishing is paused until the shop setup is reviewed</p>
              ) : null}
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 text-xs sm:w-auto">
              <label className="flex items-center gap-1.5">
              <Switch
                  checked={s.syncEnabled}
                  disabled={busy === s.id}
                  onCheckedChange={(v) => patch(s.id, { syncEnabled: v })}
                  aria-label={`Toggle price updates for ${s.name}`}
                />
                updates
              </label>
                <select onClick={(event) => event.stopPropagation()}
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
              <select onClick={(event) => event.stopPropagation()}
                value={s.adapterMode}
                disabled={busy === s.id}
                onChange={(e) => patch(s.id, { adapterMode: e.target.value })}
                className="h-8 rounded-lg border bg-background px-2 text-xs font-medium"
                aria-label={`Publishing mode for ${s.name}`}
              >
                <option value="simulation">Private test (sample prices)</option>
                <option value="live">Live (published)</option>
              </select>
                <input onClick={(event) => event.stopPropagation()}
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
                aria-label={`Update interval in hours for ${s.name}`}
                title="Update interval (hours)"
              />
              <Button
                size="sm"
                variant="outline"
                className="rounded-full"
                disabled={syncing === s.id}
                onClick={() => runSync(s.id, s.name)}
              >
                {syncing === s.id ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Update
              </Button>
            </div>
          </div>
        </div>
      ))}
      {!shops.length ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No shops.</p> : null}<AdminRecordDialog open={editing !== null} onOpenChange={(value) => !value && setEditing(null)} title={editing === "new" ? "Add shop" : "Edit shop"} description="Edit shop settings, publishing, schedule, and delivery fields." value={draft} fields={fields} onChange={(key, value) => setDraft((current) => ({ ...current, [key]: value }))} onSubmit={save} busy={busy === "dialog"} submitLabel={editing === "new" ? "Add shop" : "Save changes"} />
    </div>
  );
}
