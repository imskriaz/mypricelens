"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Cable, Loader2, Play, Workflow, Zap } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/site/shared";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUrlState } from "@/hooks/use-url-state";
import { AdminListControls, useAdminSelection } from "@/components/admin/admin-list-controls";
import { AdminRecordDialog } from "@/components/admin/admin-record-dialog";

export type ProviderShop = {
  id: string;
  name: string;
  flag: string;
  key: string;
  website: string;
  color: string;
  adapterKey: string;
  adapterMode: string;
  adapterConfig: string | null;
  syncEnabled: boolean;
  syncIntervalHours: number;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastSyncMessage: string | null;
  listings: number;
  countrySlug: string;
};

// Provider adapters — tabbed per website, powered by ONE common handler.
// Every site fetches data differently, but the pipeline is shared:
// fetch → parse (adapter) → deterministic matchKey match → daily snapshot.
export function ProviderAdapters({ shops }: { shops: ProviderShop[] }) {
  const { toast } = useToast();
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const shopIds = shops.map((shop) => shop.id);
  const [tab, setTab] = useUrlState("shopId", shops[0]?.id ?? "", shopIds);
  const [editingShop, setEditingShop] = useState<ProviderShop | null>(null);
  const [editingDraft, setEditingDraft] = useState<Record<string, unknown>>({});
  const selection = useAdminSelection(shopIds);

  const runOne = async (shopId: string, shopName: string) => {
    setRunning(true);
    try {
      const res = await fetch("/api/admin/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ shopId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      const r = json.results[0];
      toast({
        title: r.published
          ? `Published ${shopName} prices`
          : r.mode === "simulation"
            ? `Completed private ${shopName} test`
            : `${shopName} did not publish`,
        description: `${r.status} — ${r.message}`,
        variant: r.status === "FAILED" ? "destructive" : undefined,
      });
      router.refresh();
    } catch (e) {
      toast({ title: "Could not update prices", description: (e as Error).message, variant: "destructive" });
    } finally {
      setRunning(false);
    }
  };
  const bulkRun = async () => { for (const id of selection.selectedIds) { const shop = shops.find((s) => s.id === id); if (shop) await runOne(id, shop.name); } selection.clear(); };

  if (!shops.length) {
    return <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">No shops yet.</p>;
  }

  const active = shops.find((s) => s.id === tab) ?? shops[0];

  return (
    <div className="space-y-3">
      {/* common handler pipeline */}
      <div className="rounded-xl border bg-card p-3.5">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Workflow className="size-4 text-primary" /> How shop prices are updated
        </div>
        <div className="mt-2.5 grid gap-2 text-[11px] sm:grid-cols-4">
          {[
            { icon: <Cable className="size-3.5" />, title: "1 · Check", text: "Check the shop website for current prices. Private tests use sample prices." },
            { icon: <Zap className="size-3.5" />, title: "2 · Read", text: "Read product details from the shop page." },
            { icon: <Workflow className="size-3.5" />, title: "3 · Match", text: "Match shop items to products by name, brand, and size." },
            { icon: <Play className="size-3.5" />, title: "4 · Publish", text: "Publish successful shop updates. Private tests stay unpublished and send no alerts." },
          ].map((step) => (
            <div key={step.title} className="rounded-lg bg-muted/40 p-2.5">
              <div className="flex items-center gap-1 font-semibold text-foreground">{step.icon} {step.title}</div>
              <p className="mt-1 leading-relaxed text-muted-foreground">{step.text}</p>
            </div>
          ))}
        </div>
      </div>
      <AdminListControls selectedCount={selection.selectedCount} totalCount={shops.length} allSelected={selection.allSelected} partiallySelected={selection.partiallySelected} onToggleAll={selection.toggleAll} onClear={selection.clear} actions={[{ value: "run", label: "Run selected syncs" }]} onBulkAction={bulkRun} addLabel="Add provider" onAdd={() => toast({ title: "Add providers from Providers", description: "Create a provider or shop in the Providers workspace, then configure its adapter here." })} />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto max-w-full flex-wrap justify-start gap-1 rounded-2xl bg-muted/40 p-1">
          {shops.map((s) => (
            <TabsTrigger
              key={s.id}
              value={s.id}
              className="rounded-xl px-2.5 py-1.5 text-xs font-medium data-[state=active]:bg-card data-[state=active]:shadow-sm"
            >
              <span className="mr-1">{s.flag}</span>
              {s.name}
              <span
                className={cn(
                  "ml-1.5 inline-block size-1.5 rounded-full",
                  s.lastSyncStatus === "SUCCESS" ? "bg-emerald-500"
                    : s.lastSyncStatus === "PARTIAL" ? "bg-amber-500"
                    : s.lastSyncStatus === "FAILED" ? "bg-rose-500"
                    : "bg-muted-foreground/40"
                )}
                aria-label={s.lastSyncStatus ?? "unknown"}
              />
            </TabsTrigger>
          ))}
        </TabsList>

        {shops.map((s) => (
          <TabsContent key={s.id} value={s.id} className="mt-3">
            <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
              <div className="rounded-xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input type="checkbox" checked={selection.isSelected(s.id)} onChange={() => selection.toggle(s.id)} aria-label={`Select ${s.name}`} className="size-4 rounded border" />
                    <span className="size-3 rounded-full" style={{ backgroundColor: s.color }} />
                    <button type="button" className="text-left text-sm font-bold hover:underline" onClick={() => { setEditingShop(s); setEditingDraft({ adapterKey: s.adapterKey, adapterMode: s.adapterMode, syncEnabled: s.syncEnabled, syncIntervalHours: s.syncIntervalHours, website: s.website, adapterConfig: s.adapterConfig ?? "" }); }}>{s.name}</button>
                    {s.syncEnabled ? null : (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">updates off</span>
                    )}
                  </div>
                  <button
                    onClick={() => runOne(s.id, s.name)}
                    disabled={running}
                    className="flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    {running ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} {s.adapterMode === "simulation" ? "Run private test" : "Run this shop"}
                  </button>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                  {[
                    ["Connection", s.adapterKey],
                    ["Mode", s.adapterMode === "simulation" ? "Private test" : "Live prices"],
                    ["Interval", `${s.syncIntervalHours}h`],
                    ["Listings", String(s.listings)],
                    ["Shop reference", s.key],
                    ["Last run", s.lastSyncAt ? timeAgo(s.lastSyncAt) : "never"],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{k}</dt>
                      <dd className="mt-0.5 font-mono text-[11px] text-foreground">{v}</dd>
                    </div>
                  ))}
                </dl>

                {s.lastSyncMessage ? (
                  <p className="mt-3 rounded-lg bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                    Last run: {s.lastSyncMessage}
                  </p>
                ) : null}
                <a
                  href={s.website}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block truncate text-[11px] text-primary hover:underline"
                >
                  {s.website} ↗
                </a>
              </div>

              <div className="rounded-xl border bg-card p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Connection settings</p>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-muted/40 p-2.5 font-mono text-[11px] leading-relaxed">
                  {JSON.stringify(
                    s.adapterConfig ? JSON.parse(s.adapterConfig) : { note: "Default settings" },
                    null,
                    2
                  )}
                </pre>
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  {s.adapterMode === "simulation"
                    ? "Private test mode uses sample prices for existing listings. These stay unpublished and send no alerts."
                    : s.syncEnabled
                      ? "Publishing is enabled. Successful updates show current shop prices."
                      : "Publishing is paused. Review the product name and price settings to enable scheduled updates."}
                </p>
                <ScrapeConfigEditor shop={s} onSaved={() => router.refresh()} />
                <div className="mt-2 flex items-center gap-2">
                  <StatusBadge status={s.lastSyncStatus ?? "UNKNOWN"} />
                  <a
                    href={`/admin/sync?shopId=${s.id}`}
                    className="ml-auto text-[11px] font-medium text-primary hover:underline"
                  >
                    View run history →
                  </a>
                </div>
              </div>
            </div>
          </TabsContent>
        ))}
      </Tabs>
      <AdminRecordDialog
        open={Boolean(editingShop)}
        onOpenChange={(open) => !open && setEditingShop(null)}
        title={editingShop ? `Edit ${editingShop.name} connection` : "Edit provider connection"}
        description="Update adapter, publishing mode, and schedule settings."
        value={editingDraft}
        fields={[{ key: "adapterKey", label: "Adapter key" }, { key: "adapterMode", label: "Mode", type: "select", options: [{ value: "live", label: "Live" }, { value: "simulation", label: "Simulation" }] }, { key: "syncEnabled", label: "Sync enabled", type: "checkbox" }, { key: "syncIntervalHours", label: "Interval (hours)", type: "number" }, { key: "website", label: "Website", type: "url" }, { key: "adapterConfig", label: "Adapter configuration", type: "textarea" }]}
        onChange={(key, value) => setEditingDraft((current) => ({ ...current, [key]: value }))}
        onSubmit={async () => {
          if (!editingShop) return;
          try {
            const payload = { ...editingDraft };
            if (typeof payload.adapterConfig === "string") {
              try { payload.adapterConfig = payload.adapterConfig.trim() ? JSON.parse(payload.adapterConfig) : {}; }
              catch { throw new Error("Adapter configuration must be valid JSON"); }
            }
            const res = await fetch(`/api/admin/shops/${editingShop.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
            if (!res.ok) { const json = await res.json().catch(() => ({})); throw new Error(json.error ?? "Could not save connection"); }
            toast({ title: "Connection saved" }); setEditingShop(null); router.refresh();
          } catch (error) { toast({ title: "Could not save connection", description: error instanceof Error ? error.message : "Try again", variant: "destructive" }); }
        }}
        submitLabel="Save connection"
      />
    </div>
  );
}

function ScrapeConfigEditor({ shop, onSaved }: { shop: ProviderShop; onSaved: () => void }) {
  const { toast } = useToast();
  const existing = (() => { try { return shop.adapterConfig ? JSON.parse(shop.adapterConfig) as { itemSelector?: string; selectors?: Record<string, string> } : {}; } catch { return {}; } })();
  const [itemSelector, setItemSelector] = useState(existing.itemSelector ?? "");
  const [fields, setFields] = useState({ name: existing.selectors?.name ?? "", price: existing.selectors?.price ?? "", unit: existing.selectors?.unit ?? "", brand: existing.selectors?.brand ?? "", availability: existing.selectors?.availability ?? "", image: existing.selectors?.image ?? "", url: existing.selectors?.url ?? "" });
  const [preview, setPreview] = useState<{ text: string; mapSample: string; items: Record<string, string>[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const selectors = Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
    if (!selectors.name || !selectors.price) { toast({ title: "Choose where the product name and price appear", variant: "destructive" }); return; }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/shops/${shop.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ adapterMode: "live", adapterConfig: { itemSelector: itemSelector.trim() || undefined, selectors }, syncEnabled: true }) });
      const json = await res.json(); if (!res.ok) throw new Error(json.error);
      toast({ title: "Shop setup saved", description: "Scheduled publishing is now enabled for this provider." }); onSaved();
    } catch (e) { toast({ title: "Could not save shop setup", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const fetchPreview = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/scrape/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ shopId: shop.id, url: shop.website, config: { itemSelector: itemSelector.trim() || undefined, selectors: Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim())) } }) });
      const json = await res.json(); if (!res.ok) throw new Error(json.error);
      let completed: { status?: string; result?: { text: string; mapSample: string; items: Record<string, string>[] }; error?: string } = json;
      for (let attempt = 0; attempt < 30 && !["SUCCESS", "FAILED"].includes(String(completed.status)); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const poll = await fetch(`/api/scrape/preview?jobId=${encodeURIComponent(json.jobId)}`, { cache: "no-store" });
        completed = await poll.json();
      }
      if (completed.status !== "SUCCESS" || !completed.result) throw new Error(completed.error || "Preview worker did not finish in time");
      setPreview(completed.result);
    } catch (e) { toast({ title: "Preview failed", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const mapWithAi = async () => {
    if (!preview) { toast({ title: "Preview the page first" }); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/scrape/map", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: preview.mapSample, fields: ["name", "price", "unit", "brand", "availability", "image", "url"] }) });
      const json = await res.json(); if (!res.ok) throw new Error(json.error);
      const map = json.map ?? {}; setItemSelector(String(map.itemSelector ?? "")); setFields((f) => ({ ...f, ...(map.selectors ?? {}) })); toast({ title: json.source === "llm" ? "Suggested settings applied" : "Suggested settings ready", description: json.warning ?? "Review the suggested fields, then save the shop setup." });
    } catch (e) { toast({ title: "Could not suggest settings", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return <div className="mt-3 space-y-2 border-t pt-3"><p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Shop page setup</p><p className="text-[11px] text-muted-foreground">Choose where each product detail appears on the shop page. Use page selectors such as .price, preview the page, or get suggestions.</p><div className="grid gap-2 sm:grid-cols-2"><Input value={itemSelector} onChange={(e) => setItemSelector(e.target.value)} placeholder="Item selector (e.g. .product-card)" aria-label="Item selector" />{Object.entries(fields).map(([field, value]) => <Input key={field} value={value} onChange={(e) => setFields((f) => ({ ...f, [field]: e.target.value }))} placeholder={`${field} selector (e.g. .price)`} aria-label={`${field} selector`} />)}</div><div className="flex flex-wrap gap-1.5"><Button type="button" size="sm" variant="outline" className="rounded-full" disabled={busy} onClick={fetchPreview}>Preview page</Button><Button type="button" size="sm" variant="outline" className="rounded-full" disabled={busy || !preview} onClick={mapWithAi}>Suggest settings</Button><Button type="button" size="sm" className="rounded-full" disabled={busy} onClick={save}>Save shop setup</Button></div>{preview ? <div className="max-h-28 overflow-auto rounded-lg bg-muted/40 p-2 font-mono text-[10px]">{preview.items.length ? JSON.stringify(preview.items.slice(0, 3), null, 2) : preview.text.slice(0, 800)}</div> : null}</div>;
}
