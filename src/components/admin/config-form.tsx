"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export type ConfigRow = {
  key: string;
  label: string;
  hint: string | null;
  type: "string" | "number" | "boolean";
  category: string;
  value: string | number | boolean;
};

const CATEGORY_META: Record<string, { title: string; emoji: string; blurb: string }> = {
  general: { title: "General", emoji: "🌐", blurb: "Site identity and default behaviour" },
  sync: { title: "Sync engine", emoji: "🔄", blurb: "How provider snapshots are fetched" },
  community: { title: "Community", emoji: "👥", blurb: "User price reports & product listings" },
  intake: { title: "Public intake", emoji: "📥", blurb: "'Submit a website' pipeline" },
  display: { title: "Display", emoji: "🎛️", blurb: "What the public pages show" },
};

export function ConfigForm({ rows, pendingSubmissions }: { rows: ConfigRow[]; pendingSubmissions: number }) {
  const { toast } = useToast();
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string | number | boolean>>(
    Object.fromEntries(rows.map((r) => [r.key, r.value]))
  );
  const [busy, setBusy] = useState(false);

  const categories = [...new Set(rows.map((r) => r.category))];

  const save = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ updates: values }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast({ title: "Configuration saved", description: `${json.applied.length} settings applied` });
      router.refresh();
    } catch (e) {
      toast({ title: "Save failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span className="rounded-full border bg-card px-2.5 py-1">{rows.length} settings</span>
          <span className="rounded-full border bg-card px-2.5 py-1 text-amber-600 dark:text-amber-400">{pendingSubmissions} pending source submissions</span>
        </div>
        <Button onClick={save} disabled={busy} className="rounded-full">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save all changes
        </Button>
      </div>

      {categories.map((cat) => {
        const meta = CATEGORY_META[cat] ?? { title: cat, emoji: "⚙️", blurb: "" };
        const catRows = rows.filter((r) => r.category === cat);
        return (
          <section key={cat} className="rounded-xl border bg-card">
            <div className="border-b bg-muted/50 px-4 py-2.5">
              <h2 className="text-sm font-bold">{meta.emoji} {meta.title}</h2>
              <p className="text-[11px] text-muted-foreground">{meta.blurb}</p>
            </div>
            <div className="divide-y">
              {catRows.map((r) => (
                <div key={r.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{r.label}</p>
                    <p className="text-[11px] text-muted-foreground">
                      <code className="rounded bg-muted px-1">{r.key}</code>
                      {r.hint ? ` — ${r.hint}` : ""}
                    </p>
                  </div>
                  <div className={cn("shrink-0", r.type === "boolean" ? "flex items-center gap-2" : "w-56")}>
                    {r.type === "boolean" ? (
                      <Switch
                        checked={Boolean(values[r.key])}
                        onCheckedChange={(v) => setValues((prev) => ({ ...prev, [r.key]: v }))}
                        aria-label={r.label}
                      />
                    ) : r.type === "number" ? (
                      <Input
                        type="number"
                        value={String(values[r.key])}
                        onChange={(e) => setValues((prev) => ({ ...prev, [r.key]: Number(e.target.value) }))}
                        aria-label={r.label}
                      />
                    ) : (
                      <Input
                        value={String(values[r.key])}
                        onChange={(e) => setValues((prev) => ({ ...prev, [r.key]: e.target.value }))}
                        aria-label={r.label}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      <div className="flex justify-end">
        <Button onClick={save} disabled={busy} className="rounded-full">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save all changes
        </Button>
      </div>
    </div>
  );
}
