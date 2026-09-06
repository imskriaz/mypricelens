"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Database, Loader2, Save } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export type HarvestDefinitionRecord = {
  id: string;
  key: string;
  adapterKey: string;
  version: string;
  enabled: boolean;
  strategy: string;
  config: Record<string, unknown>;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  shops: Array<{ id: string; name: string; adapterKey: string; flag: string }>;
};

type Draft = Pick<HarvestDefinitionRecord, "enabled" | "strategy" | "version" | "notes"> & { configText: string };

function draftFrom(record: HarvestDefinitionRecord): Draft {
  return {
    enabled: record.enabled,
    strategy: record.strategy,
    version: record.version,
    notes: record.notes ?? "",
    configText: JSON.stringify(record.config ?? {}, null, 2),
  };
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? <p className="text-[11px] leading-relaxed text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function HarvestDefinitions({ definitions }: { definitions: HarvestDefinitionRecord[] }) {
  const { toast } = useToast();
  const [openId, setOpenId] = useState<string | undefined>(definitions[0]?.id);
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => Object.fromEntries(definitions.map((record) => [record.id, draftFrom(record)])));
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const definitionCount = definitions.length;
  const linkedShopCount = useMemo(() => definitions.reduce((total, definition) => total + definition.shops.length, 0), [definitions]);

  const update = <K extends keyof Draft>(id: string, key: K, value: Draft[K]) => {
    setDrafts((current) => ({ ...current, [id]: { ...current[id], [key]: value } }));
  };

  const save = async (record: HarvestDefinitionRecord) => {
    const draft = drafts[record.id] ?? draftFrom(record);
    let config: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(draft.configText);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Configuration must be a JSON object.");
      config = parsed as Record<string, unknown>;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Configuration must be valid JSON.";
      setErrors((current) => ({ ...current, [record.id]: message }));
      toast({ title: "Definition not saved", description: message, variant: "destructive" });
      return;
    }
    setSavingId(record.id);
    setErrors((current) => ({ ...current, [record.id]: "" }));
    try {
      const response = await fetch("/api/admin/harvest-definitions", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: record.id, enabled: draft.enabled, strategy: draft.strategy, version: draft.version, notes: draft.notes, config }),
      });
      const payload = (await response.json().catch(() => null)) as { error?: string; definition?: HarvestDefinitionRecord } | null;
      if (!response.ok) throw new Error(payload?.error || "Could not save this definition.");
      if (payload?.definition) {
        setDrafts((current) => ({ ...current, [record.id]: draftFrom(payload.definition!) }));
      }
      toast({ title: `${record.key} definition saved`, description: "The next import will use this database configuration." });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save this definition.";
      setErrors((current) => ({ ...current, [record.id]: message }));
      toast({ title: "Definition not saved", description: message, variant: "destructive" });
    } finally {
      setSavingId(null);
    }
  };

  if (!definitionCount) {
    return (
      <div className="rounded-xl border border-dashed bg-card px-4 py-10 text-center">
        <Database className="mx-auto size-5 text-muted-foreground" aria-hidden="true" />
        <p className="mt-2 text-sm font-semibold">No harvest definitions are available</p>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">Definitions are database records that connect shops to their importer policy. Add one through the controlled data setup before enabling a shop.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border bg-card p-3.5">
        <div className="flex items-start gap-2">
          <Database className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-bold">Database harvest definitions</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">These records are the source of truth for importer version, strategy, and policy. Code drivers execute the selected definition; they do not replace its settings.</p>
            <p className="mt-2 text-[11px] text-muted-foreground">{definitionCount} definition{definitionCount === 1 ? "" : "s"} · {linkedShopCount} linked shop{linkedShopCount === 1 ? "" : "s"}</p>
          </div>
        </div>
      </div>

      <Accordion type="single" collapsible value={openId} onValueChange={(value) => setOpenId(value || undefined)} className="overflow-hidden rounded-xl border bg-card px-3 sm:px-4">
        {definitions.map((record) => {
          const draft = drafts[record.id] ?? draftFrom(record);
          const saving = savingId === record.id;
          const error = errors[record.id];
          const panelId = `harvest-definition-panel-${record.id}`;
          return (
            <AccordionItem key={record.id} value={record.id} className="border-b last:border-b-0">
              <AccordionTrigger className="min-w-0 gap-3 py-3 no-underline hover:no-underline">
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className={cn("size-2 shrink-0 rounded-full", record.enabled ? "bg-emerald-500" : "bg-muted-foreground/40")} aria-hidden="true" />
                  <span className="min-w-0 text-left">
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                      <span className="truncate">{record.key}</span>
                      <Badge variant={record.enabled ? "secondary" : "outline"} className="text-[9px] uppercase tracking-wide">{record.enabled ? "enabled" : "paused"}</Badge>
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] font-normal text-muted-foreground">{record.adapterKey} · {record.strategy} · v{record.version} · {record.shops.length} linked shop{record.shops.length === 1 ? "" : "s"}</span>
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent className="pb-3">
                <form onSubmit={(event) => { event.preventDefault(); void save(record); }} className="space-y-4" aria-label={`Edit ${record.key} harvest definition`}>
                  <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    <Field id={`${panelId}-key`} label="Definition key" hint="Stable identity used by shop connections.">
                      <Input id={`${panelId}-key`} value={record.key} readOnly aria-readonly="true" className="font-mono" />
                    </Field>
                    <Field id={`${panelId}-adapter`} label="Execution driver" hint="The driver is code; this row controls its active policy.">
                      <Input id={`${panelId}-adapter`} value={record.adapterKey} readOnly aria-readonly="true" className="font-mono" />
                    </Field>
                    <Field id={`${panelId}-version`} label="Definition version" hint="Record the policy version used for auditability.">
                      <Input id={`${panelId}-version`} value={draft.version} onChange={(event) => update(record.id, "version", event.target.value)} maxLength={120} autoComplete="off" />
                    </Field>
                    <Field id={`${panelId}-strategy`} label="Fetch strategy" hint="Use the lightest strategy that reliably reads this shop.">
                      <select id={`${panelId}-strategy`} value={draft.strategy} onChange={(event) => update(record.id, "strategy", event.target.value)} className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 flex h-9 w-full rounded-md border px-3 py-1 text-sm outline-none focus-visible:ring-[3px]">
                        <option value="HTTP">HTTP</option>
                        <option value="JSON">JSON endpoint</option>
                        <option value="BROWSER">Browser</option>
                      </select>
                    </Field>
                    <label htmlFor={`${panelId}-enabled`} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md border bg-background px-3 text-xs font-medium sm:col-span-2">
                      <Checkbox id={`${panelId}-enabled`} checked={draft.enabled} onCheckedChange={(checked) => update(record.id, "enabled", checked === true)} />
                      <span>Definition enabled</span>
                      <span className="ml-auto text-[11px] font-normal text-muted-foreground">Disable before changing an unverified policy.</span>
                    </label>
                    <Field id={`${panelId}-config`} label="Importer configuration" hint="JSON policy consumed by the common handler and this shop's driver.">
                      <Textarea id={`${panelId}-config`} rows={10} value={draft.configText} onChange={(event) => update(record.id, "configText", event.target.value)} className="min-h-48 font-mono text-xs" spellCheck={false} />
                    </Field>
                    <Field id={`${panelId}-notes`} label="Operator notes" hint="Keep provenance, rollout, or challenge notes close to the definition.">
                      <Textarea id={`${panelId}-notes`} rows={10} value={draft.notes ?? ""} onChange={(event) => update(record.id, "notes", event.target.value)} className="min-h-48 text-xs" maxLength={2_000} />
                    </Field>
                  </div>

                  <div className="rounded-lg bg-muted/40 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                    <span className="font-semibold text-foreground">Linked shops:</span>{" "}
                    {record.shops.length ? record.shops.map((shop) => `${shop.flag} ${shop.name}`).join(" · ") : "none"}
                  </div>
                  {error ? <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p> : null}
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                    <p className="mr-auto text-[11px] text-muted-foreground">Saved changes apply on the next import.</p>
                    <Button type="submit" size="sm" disabled={saving}>
                      {saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Save className="size-3.5" aria-hidden="true" />}
                      {saving ? "Saving…" : "Save definition"}
                    </Button>
                  </div>
                </form>
              </AccordionContent>
            </AccordionItem>
          );
        })}
      </Accordion>
    </div>
  );
}
