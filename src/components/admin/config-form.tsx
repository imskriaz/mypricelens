"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, MailWarning, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { AiRuntimeStatus } from "@/lib/ai-runtime";

export type ConfigRow = {
  key: string;
  label: string;
  hint: string | null;
  type: "string" | "number" | "boolean";
  category: string;
  value: string | number | boolean;
  secret: boolean;
  configured: boolean;
};

type EmailStatus = {
  configured: boolean;
  transport: "smtp" | "http" | null;
  label: string;
  message: string;
  sent: number;
  queued: number;
  failed: number;
};

const CATEGORY_META: Record<string, { title: string; emoji: string; blurb: string }> = {
  general: { title: "General", emoji: "🌐", blurb: "Site identity and default behaviour" },
  email: { title: "Email delivery", emoji: "✉️", blurb: "Sender details and message delivery status" },
  sync: { title: "Price updates", emoji: "🔄", blurb: "Shop prices and update schedules" },
  community: { title: "Community", emoji: "👥", blurb: "User price reports & product listings" },
  intake: { title: "Public intake", emoji: "📥", blurb: "Provider submissions and review" },
  display: { title: "Display", emoji: "🎛️", blurb: "What the public pages show" },
};

export function ConfigForm({
  rows,
  pendingSubmissions,
  email,
  ai,
}: {
  rows: ConfigRow[];
  pendingSubmissions: number;
  email: EmailStatus;
  ai?: AiRuntimeStatus;
}) {
  const { toast } = useToast();
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string | number | boolean>>(
    Object.fromEntries(rows.map((r) => [r.key, r.value]))
  );
  const [busy, setBusy] = useState(false);
  const [clearSecrets, setClearSecrets] = useState<string[]>([]);

  const categories = [...new Set(rows.map((r) => r.category))];

  const save = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ updates: values, clearSecrets }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      toast({ title: "Settings saved", description: `${json.applied.length} settings applied` });
      setClearSecrets([]);
      router.refresh();
    } catch (e) {
      toast({ title: "Save failed", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {ai ? <div className={cn("rounded-xl border px-4 py-3", ai.configured ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/5")} role="status"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">LLM integration</p><p className="text-[11px] text-muted-foreground">{ai.configured ? `External ${ai.provider} provider configured${ai.model ? ` · ${ai.model}` : ""}.` : "Catalog-grounded fallback is active. Add a local provider configuration to enable external completions."}</p></div><span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", ai.configured ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300")}>{ai.configured ? "Ready" : "Fallback"}</span></div></div> : null}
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
            {cat === "email" ? (
              <div
                className={cn(
                  "flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3 text-xs",
                  email.configured ? "bg-emerald-500/5" : "bg-amber-500/5",
                )}
                role="status"
              >
                <div className="flex min-w-0 items-start gap-2">
                  {email.configured ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <MailWarning className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  )}
                  <div>
                    <p className="font-semibold">{email.label}</p>
                    <p className="text-[11px] text-muted-foreground">{email.message}</p>
                  </div>
                </div>
                <p className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                  {email.sent} sent · {email.queued} queued · {email.failed} failed
                </p>
              </div>
            ) : null}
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
                    ) : r.key === "email.transport" ? (
                      <Select
                        value={String(values[r.key])}
                        onValueChange={(value) => setValues((prev) => ({ ...prev, [r.key]: value }))}
                      >
                        <SelectTrigger aria-label={r.label}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="auto">Automatic</SelectItem>
                          <SelectItem value="smtp">SMTP only</SelectItem>
                          <SelectItem value="http">Email API only</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : r.type === "number" ? (
                      <Input
                        type="number"
                        value={String(values[r.key])}
                        onChange={(e) => setValues((prev) => ({ ...prev, [r.key]: Number(e.target.value) }))}
                        aria-label={r.label}
                      />
                    ) : r.secret ? (
                      <div className="space-y-1.5">
                        <Input
                          type="password"
                          value={String(values[r.key])}
                          placeholder={r.configured && !clearSecrets.includes(r.key) ? "Stored — enter a replacement" : "Enter password"}
                          onChange={(event) => {
                            setValues((prev) => ({ ...prev, [r.key]: event.target.value }));
                            setClearSecrets((current) => current.filter((key) => key !== r.key));
                          }}
                          aria-label={r.label}
                          autoComplete="new-password"
                        />
                        {r.configured && !clearSecrets.includes(r.key) ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground underline-offset-2 hover:text-destructive hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            onClick={() => {
                              setValues((prev) => ({ ...prev, [r.key]: "" }));
                              setClearSecrets((current) => [...new Set([...current, r.key])]);
                            }}
                          >
                            <Trash2 className="size-3" /> Remove stored password
                          </button>
                        ) : clearSecrets.includes(r.key) ? (
                          <button
                            type="button"
                            className="text-[10px] font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            onClick={() => setClearSecrets((current) => current.filter((key) => key !== r.key))}
                          >
                            Keep stored password
                          </button>
                        ) : null}
                      </div>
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
