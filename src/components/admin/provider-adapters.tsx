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
          ? `Published ${shopName} snapshot`
          : r.mode === "simulation"
            ? `Completed private ${shopName} simulation`
            : `${shopName} did not publish`,
        description: `${r.status} — ${r.message}`,
        variant: r.status === "FAILED" ? "destructive" : undefined,
      });
      router.refresh();
    } catch (e) {
      toast({ title: "Sync failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setRunning(false);
    }
  };

  if (!shops.length) {
    return <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">No shops yet.</p>;
  }

  const active = shops.find((s) => s.id === tab) ?? shops[0];

  return (
    <div className="space-y-3">
      {/* common handler pipeline */}
      <div className="rounded-xl border bg-card p-3.5">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Workflow className="size-4 text-primary" /> One common handler — every website
        </div>
        <div className="mt-2.5 grid gap-2 text-[11px] sm:grid-cols-4">
          {[
            { icon: <Cable className="size-3.5" />, title: "1 · Fetch", text: "Live adapters fetch the provider page. Simulation is an explicit administrator-only test." },
            { icon: <Zap className="size-3.5" />, title: "2 · Parse", text: "Site-specific parsing lives inside the adapter; the interface stays identical." },
            { icon: <Workflow className="size-3.5" />, title: "3 · Match", text: "Items map to canonical products by deterministic matchKey — no duplicates, ever." },
            { icon: <Play className="size-3.5" />, title: "4 · Snapshot", text: "Live records publish to the marketplace. Simulation records stay private and send no alerts." },
          ].map((step) => (
            <div key={step.title} className="rounded-lg bg-muted/40 p-2.5">
              <div className="flex items-center gap-1 font-semibold text-foreground">{step.icon} {step.title}</div>
              <p className="mt-1 leading-relaxed text-muted-foreground">{step.text}</p>
            </div>
          ))}
        </div>
      </div>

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
                    <span className="size-3 rounded-full" style={{ backgroundColor: s.color }} />
                    <p className="text-sm font-bold">{s.name}</p>
                    {s.syncEnabled ? null : (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">sync off</span>
                    )}
                  </div>
                  <button
                    onClick={() => runOne(s.id, s.name)}
                    disabled={running || (s.adapterMode === "live" && !s.syncEnabled)}
                    className="flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    {running ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} {s.adapterMode === "simulation" ? "Run private test" : "Run this shop"}
                  </button>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                  {[
                    ["Adapter", s.adapterKey],
                    ["Mode", s.adapterMode],
                    ["Interval", `${s.syncIntervalHours}h`],
                    ["Listings", String(s.listings)],
                    ["Shop key", s.key],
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
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Adapter config</p>
                <pre className="mt-2 overflow-x-auto rounded-lg bg-muted/40 p-2.5 font-mono text-[11px] leading-relaxed">
                  {JSON.stringify(
                    s.adapterConfig ? JSON.parse(s.adapterConfig) : { note: "no config — engine defaults" },
                    null,
                    2
                  )}
                </pre>
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  {s.adapterMode === "simulation"
                    ? "Private test mode: generates test records only for existing listings. It never publishes prices, changes public stock, creates catalog rows, or sends alerts."
                    : s.syncEnabled
                      ? "Live and enabled: successful mapped fetches publish current provider snapshots."
                      : "Live but locked: save a reviewed name and price mapping to enable scheduled publishing."}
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
    if (!selectors.name || !selectors.price) { toast({ title: "Name and price selectors are required", variant: "destructive" }); return; }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/shops/${shop.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ adapterMode: "live", adapterConfig: { itemSelector: itemSelector.trim() || undefined, selectors }, syncEnabled: true }) });
      const json = await res.json(); if (!res.ok) throw new Error(json.error);
      toast({ title: "Live mapping saved", description: "Scheduled publishing is now enabled for this provider." }); onSaved();
    } catch (e) { toast({ title: "Could not save mapping", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const fetchPreview = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/scrape/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: shop.website, config: { itemSelector: itemSelector.trim() || undefined, selectors: Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim())) } }) });
      const json = await res.json(); if (!res.ok) throw new Error(json.error); setPreview({ text: json.result.text, mapSample: json.result.mapSample, items: json.result.items });
    } catch (e) { toast({ title: "Preview failed", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const mapWithAi = async () => {
    if (!preview) { toast({ title: "Preview the page first" }); return; }
    setBusy(true);
    try {
      const res = await fetch("/api/scrape/map", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: preview.mapSample, fields: ["name", "price", "unit", "brand", "availability", "image", "url"] }) });
      const json = await res.json(); if (!res.ok) throw new Error(json.error);
      const map = json.map ?? {}; setItemSelector(String(map.itemSelector ?? "")); setFields((f) => ({ ...f, ...(map.selectors ?? {}) })); toast({ title: json.source === "llm" ? "LLM mapping applied" : "Deterministic mapping suggested", description: json.warning ?? "Review selectors, then save the mapping." });
    } catch (e) { toast({ title: "AI mapping failed", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return <div className="mt-3 space-y-2 border-t pt-3"><p className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Live page mapping</p><p className="text-[11px] text-muted-foreground">Select CSS class/id selectors for each field, preview the real page, or let the mapper suggest selectors.</p><div className="grid gap-2 sm:grid-cols-2"><Input value={itemSelector} onChange={(e) => setItemSelector(e.target.value)} placeholder="Item selector (e.g. .product-card)" aria-label="Item selector" />{Object.entries(fields).map(([field, value]) => <Input key={field} value={value} onChange={(e) => setFields((f) => ({ ...f, [field]: e.target.value }))} placeholder={`${field} selector (e.g. .price)`} aria-label={`${field} selector`} />)}</div><div className="flex flex-wrap gap-1.5"><Button type="button" size="sm" variant="outline" className="rounded-full" disabled={busy} onClick={fetchPreview}>Preview page</Button><Button type="button" size="sm" variant="outline" className="rounded-full" disabled={busy || !preview} onClick={mapWithAi}>Map with AI</Button><Button type="button" size="sm" className="rounded-full" disabled={busy} onClick={save}>Save live mapping</Button></div>{preview ? <div className="max-h-28 overflow-auto rounded-lg bg-muted/40 p-2 font-mono text-[10px]">{preview.items.length ? JSON.stringify(preview.items.slice(0, 3), null, 2) : preview.text.slice(0, 800)}</div> : null}</div>;
}
