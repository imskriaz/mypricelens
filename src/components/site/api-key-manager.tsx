"use client";

// ApiKeyManager — partner API tools in /me/dashboard. The SAME generate/verify pattern
// works for every role: shop owners push prices for their shops, producers
// push supply offers, admins can trigger syncs. Scopes derive from the user's
// granted roles; the raw key is shown ONCE at creation.
import { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, Trash2, Loader2, Copy, Check, Terminal, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type KeyRow = {
  id: string;
  label: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

const SCOPE_INFO: Record<string, { label: string; desc: string; example: string }> = {
  "prices.push": {
    label: "prices.push",
    desc: "Update your shop's prices (and stock + product image URLs) from your own system.",
    example: `curl -X POST /api/partner/prices \\
  -H "x-api-key: pl_…" -H "content-type: application/json" \\
  -d '{"shop":"bd-meena","items":[{"slug":"onion","price":96,"inStock":true}]}'`,
  },
  "offers.push": {
    label: "offers.push",
    desc: "List supply offers in the Market from your ERP / farm software.",
    example: `curl -X POST /api/partner/offers \\
  -H "x-api-key: pl_…" -H "content-type: application/json" \\
  -d '{"title":"Onion harvest — 3 acres","unit":"kg","quantity":4000,"askingPrice":78}'`,
  },
  "sync.trigger": {
    label: "sync.trigger",
    desc: "Trigger a data sync for shops you own.",
    example: `curl -X POST /api/admin/sync \\
  -H "x-api-key: pl_…" -H "content-type: application/json" \\
  -d '{"shop":"bd-meena"}'`,
  },
};

export function ApiKeyManager({ shopKeys }: { shopKeys: string[] }) {
  const { toast } = useToast();
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [allowed, setAllowed] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [freshKey, setFreshKey] = useState<{ key: string; label: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pendingRevoke, setPendingRevoke] = useState<KeyRow | null>(null);
  const [revoking, setRevoking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/partner/keys");
      const json = await res.json();
      setKeys(json.keys ?? []);
      setAllowed(json.allowedScopes ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    setCreating(true);
    try {
      const res = await fetch("/api/partner/keys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label, scopes: allowed }),
      });
      const json = await res.json();
      if (res.ok) {
        setFreshKey({ key: json.key, label });
        setLabel("");
        await load();
      } else {
        toast({ title: "Couldn't create key", description: json.error, variant: "destructive" });
      }
    } finally {
      setCreating(false);
    }
  };

  const revoke = async () => {
    if (!pendingRevoke) return;
    setRevoking(true);
    try {
      const res = await fetch(`/api/partner/keys?id=${pendingRevoke.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Could not revoke the API key.");
      toast({ title: "Key revoked", description: "Machine access using it stops immediately." });
      setPendingRevoke(null);
      await load();
    } catch (error) {
      toast({
        title: "Could not revoke key",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      });
    } finally {
      setRevoking(false);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard unavailable */ }
  };

  const live = keys.filter((k) => !k.revokedAt);

  return (
    <section className="rounded-2xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          <KeyRound className="size-4 text-primary" /> API access — update your store from anywhere
        </h2>
        <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
          <ShieldCheck className="size-3" /> keys are hashed · shown once
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        Push prices, stock and product images for your shop straight from your POS or ERP. The same key pattern
        works for every role — producers list supply offers, admins trigger syncs.
      </p>

      {/* create */}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1 space-y-1">
          <Label htmlFor="api-label" className="text-[11px]">Key label</Label>
          <Input
            id="api-label"
            placeholder="e.g. POS integration · shop-server"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="h-9"
          />
        </div>
        <Button size="sm" className="rounded-full" onClick={create} disabled={creating || !allowed.length || label.length < 2}>
          {creating ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Plus className="mr-1 size-3.5" />}
          Create key {allowed.length ? `(${allowed.length} scope${allowed.length === 1 ? "" : "s"})` : ""}
        </Button>
      </div>

      {/* the fresh key — shown once */}
      {freshKey ? (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900 dark:bg-amber-950/30">
          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            Copy this now — it won&apos;t be shown again
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-card px-2.5 py-1.5 font-mono text-[12px]">{freshKey.key}</code>
            <Button size="sm" variant="outline" className="shrink-0 rounded-full" onClick={() => copy(freshKey.key)}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            </Button>
          </div>
        </div>
      ) : null}

      {/* keys list */}
      {loading ? (
        <div className="flex h-16 items-center justify-center">
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        </div>
      ) : live.length ? (
        <ul className="mt-3 space-y-1.5">
          {live.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-[13px] font-semibold">{k.label}</span>
                <span className="block font-mono text-[11px] text-muted-foreground">{k.keyPrefix}…</span>
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                {k.scopes.map((s) => (
                  <span key={s} className="rounded-full bg-muted px-1.5 py-0.5 font-mono text-[9px] font-semibold">{s}</span>
                ))}
                <span className="text-[10px] text-muted-foreground">
                  {k.lastUsedAt ? `used ${new Date(k.lastUsedAt).toLocaleDateString()}` : "never used"}
                </span>
                <button
                  onClick={() => setPendingRevoke(k)}
                  className="flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/60"
                  aria-label={`Revoke ${k.label}`}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-xl border border-dashed px-3 py-4 text-center text-[12px] text-muted-foreground">
          No live keys yet — create one above to connect your system.
        </p>
      )}

      {/* endpoint docs */}
      {allowed.length ? (
        <details className="mt-3 rounded-xl border bg-muted/20 px-3 py-2">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[12px] font-semibold">
            <Terminal className="size-3.5 text-primary" /> Endpoint reference for your scopes
          </summary>
          <div className="mt-2 space-y-2.5">
            {allowed.map((s) => (
              <div key={s}>
                <p className="text-[11px] font-bold font-mono">{SCOPE_INFO[s]?.label ?? s}</p>
                <p className="text-[11px] leading-relaxed text-muted-foreground">{SCOPE_INFO[s]?.desc}</p>
                <pre className="mt-1 overflow-x-auto rounded-lg bg-card px-2.5 py-1.5 font-mono text-[10px] leading-relaxed">
                  {SCOPE_INFO[s]?.example}
                </pre>
              </div>
            ))}
            {shopKeys.length ? (
              <p className="text-[11px] text-muted-foreground">
                Your shop keys: <code className="font-mono">{shopKeys.join(", ")}</code> — pass as the{" "}
                <code className="font-mono">&quot;shop&quot;</code> field.
              </p>
            ) : null}
          </div>
        </details>
      ) : null}

      <ConfirmDialog
        open={pendingRevoke !== null}
        onOpenChange={(open) => !open && setPendingRevoke(null)}
        title="Revoke API key?"
        description={`Any integration using ${pendingRevoke?.label ?? "this key"} will stop immediately.`}
        confirmLabel="Revoke key"
        onConfirm={revoke}
        busy={revoking}
      />
    </section>
  );
}
