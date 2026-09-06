"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ChevronDown, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { AdminListControls, useAdminSelection } from "@/components/admin/admin-list-controls";
import { AdminRecordDialog } from "@/components/admin/admin-record-dialog";

export type ScheduleShop = {
  id: string;
  name: string;
  flag: string;
  syncEnabled: boolean;
  syncIntervalHours: number;
  scheduleTimezone: string;
  scheduleWindowStart: string;
  scheduleWindowEnd: string;
  scheduleJitterMinutes: number;
  scheduleMaxRetries: number;
  scheduleBackoffMinutes: number;
  schedulePriority: number;
  scheduleProofLimit: number;
  scheduleMaxItems: number;
  nextSyncAt: string | null;
};

type ScheduleDraft = Omit<
  ScheduleShop,
  "id" | "name" | "flag" | "nextSyncAt"
>;

function draftFromShop(shop: ScheduleShop): ScheduleDraft {
  return {
    syncEnabled: shop.syncEnabled,
    syncIntervalHours: shop.syncIntervalHours || 24,
    scheduleTimezone: shop.scheduleTimezone || "Asia/Dhaka",
    scheduleWindowStart: shop.scheduleWindowStart || "00:00",
    scheduleWindowEnd: shop.scheduleWindowEnd || "23:59",
    scheduleJitterMinutes: shop.scheduleJitterMinutes ?? 15,
    scheduleMaxRetries: shop.scheduleMaxRetries ?? 3,
    scheduleBackoffMinutes: shop.scheduleBackoffMinutes ?? 30,
    schedulePriority: shop.schedulePriority ?? 50,
    scheduleProofLimit: shop.scheduleProofLimit ?? 2,
    scheduleMaxItems: shop.scheduleMaxItems ?? 80,
  };
}

function nextRunLabel(value: string | null, timezone: string) {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not scheduled";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: timezone || "UTC",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  }
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="text-[11px] font-semibold text-foreground">
        {label}
      </label>
      {children}
      {hint ? <p className="text-[10px] leading-tight text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function ScheduleManager({ shops }: { shops: ScheduleShop[] }) {
  const { toast } = useToast();
  const router = useRouter();
  const [openShopId, setOpenShopId] = useState<string | null>(shops[0]?.id ?? null);
  const [drafts, setDrafts] = useState<Record<string, ScheduleDraft>>(() =>
    Object.fromEntries(shops.map((shop) => [shop.id, draftFromShop(shop)]))
  );
  const [savingShopId, setSavingShopId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [editingShop, setEditingShop] = useState<ScheduleShop | null>(null);
  const selection = useAdminSelection(shops.map((shop) => shop.id));

  const updateDraft = <K extends keyof ScheduleDraft>(shopId: string, key: K, value: ScheduleDraft[K]) => {
    setDrafts((current) => ({
      ...current,
      [shopId]: { ...current[shopId], [key]: value },
    }));
  };

  const saveShop = async (shop: ScheduleShop) => {
    const draft = drafts[shop.id];
    if (!draft) return;
    if (!draft.scheduleTimezone.trim()) {
      setErrors((current) => ({ ...current, [shop.id]: "Enter a valid IANA timezone, such as Asia/Dhaka." }));
      return;
    }
    setSavingShopId(shop.id);
    setErrors((current) => ({ ...current, [shop.id]: "" }));
    try {
      const response = await fetch(`/api/admin/shops/${shop.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || "Could not save this schedule.");
      toast({ title: `${shop.name} schedule saved`, description: "The next run will use these settings." });
      router.refresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save this schedule.";
      setErrors((current) => ({ ...current, [shop.id]: message }));
      toast({ title: "Schedule not saved", description: message, variant: "destructive" });
    } finally {
      setSavingShopId(null);
    }
  };
  const saveSchedule = async (event: FormEvent<HTMLFormElement>, shop: ScheduleShop) => { event.preventDefault(); await saveShop(shop); };
  const bulkAction = async (action: string) => {
    for (const id of selection.selectedIds) {
      const shop = shops.find((item) => item.id === id); if (!shop) continue;
      const draft = drafts[id]; if (!draft) continue;
      if (action === "pause") updateDraft(id, "syncEnabled", false);
      if (action === "enable") updateDraft(id, "syncEnabled", true);
      await fetch(`/api/admin/shops/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...draft, syncEnabled: action === "enable" }) });
    }
    selection.clear(); router.refresh();
  };

  if (!shops.length) {
    return <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">No shops yet.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border bg-card p-3.5">
        <div className="flex items-start gap-2">
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">Schedule manager</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              Choose a safe update window for each shop. Expand one shop at a time to keep the controls quick to scan.
            </p>
            <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
              The scheduler checks every 5 minutes. Each shop is due after its interval (24 hours by default), then runs only inside this window. Failed runs retry with exponential backoff; jitter spreads starts. The shared handler runs discover → parse → match → persist → change-proof, while each shop definition supplies only its site-specific extraction logic.
            </p>
          </div>
        </div>
      </div>
      <AdminListControls selectedCount={selection.selectedCount} totalCount={shops.length} allSelected={selection.allSelected} partiallySelected={selection.partiallySelected} onToggleAll={selection.toggleAll} onClear={selection.clear} actions={[{ value: "enable", label: "Enable schedules" }, { value: "pause", label: "Pause schedules" }]} onBulkAction={bulkAction} addLabel="Add schedule" onAdd={() => toast({ title: "Schedules belong to shops", description: "Add a shop first, then configure its schedule here." })} />

      <div className="space-y-2">
        {shops.map((shop) => {
          const draft = drafts[shop.id] ?? draftFromShop(shop);
          const isOpen = openShopId === shop.id;
          const isSaving = savingShopId === shop.id;
          const panelId = `schedule-panel-${shop.id}`;
          const headingId = `schedule-heading-${shop.id}`;
          const error = errors[shop.id];

          return (
            <section key={shop.id} className="overflow-hidden rounded-xl border bg-card">
              <button
                type="button"
                id={headingId}
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => { setOpenShopId(isOpen ? null : shop.id); setEditingShop(shop); }}
                className="flex w-full min-w-0 items-center justify-between gap-3 p-3 text-left hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <input type="checkbox" checked={selection.isSelected(shop.id)} onChange={(event) => { event.stopPropagation(); selection.toggle(shop.id); }} aria-label={`Select ${shop.name}`} className="size-4 rounded border" />
                  <span className="text-base" aria-hidden="true">{shop.flag}</span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                      <span className="truncate">{shop.name}</span>
                      <span className={cn(
                        "rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide",
                        shop.syncEnabled ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground"
                      )}>
                        {shop.syncEnabled ? "enabled" : "paused"}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                      Next run: {nextRunLabel(shop.nextSyncAt, draft.scheduleTimezone)} · every {draft.syncIntervalHours}h
                    </span>
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  <span className="hidden sm:inline">Priority {draft.schedulePriority}</span>
                  <ChevronDown className={cn("size-4 transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
                </span>
              </button>

              {isOpen ? (
                <div id={panelId} role="region" aria-labelledby={headingId} className="border-t bg-muted/10 p-3.5">
                  <form onSubmit={(event) => saveSchedule(event, shop)} className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <Field id={`${panelId}-enabled`} label="Automatic updates" hint="Pause without losing the configuration.">
                        <label htmlFor={`${panelId}-enabled`} className="flex h-9 cursor-pointer items-center gap-2 rounded-md border bg-background px-3 text-xs font-medium">
                          <input id={`${panelId}-enabled`} type="checkbox" checked={draft.syncEnabled} onChange={(event) => updateDraft(shop.id, "syncEnabled", event.target.checked)} />
                          {draft.syncEnabled ? "Enabled" : "Paused"}
                        </label>
                      </Field>
                      <Field id={`${panelId}-timezone`} label="Time zone" hint="IANA name, for example Asia/Dhaka.">
                        <Input
                          id={`${panelId}-timezone`}
                          value={draft.scheduleTimezone}
                          onChange={(event) => updateDraft(shop.id, "scheduleTimezone", event.target.value)}
                          placeholder="Asia/Dhaka"
                          autoComplete="off"
                        />
                      </Field>
                      <Field id={`${panelId}-interval`} label="Interval (hours)" hint="How often the shop is considered.">
                        <Input
                          id={`${panelId}-interval`}
                          type="number"
                          min={1}
                          max={168}
                          value={draft.syncIntervalHours}
                          onChange={(event) => updateDraft(shop.id, "syncIntervalHours", Number(event.target.value))}
                        />
                      </Field>
                      <Field id={`${panelId}-start`} label="Window starts">
                        <Input
                          id={`${panelId}-start`}
                          type="time"
                          value={draft.scheduleWindowStart}
                          onChange={(event) => updateDraft(shop.id, "scheduleWindowStart", event.target.value)}
                        />
                      </Field>
                      <Field id={`${panelId}-end`} label="Window ends">
                        <Input
                          id={`${panelId}-end`}
                          type="time"
                          value={draft.scheduleWindowEnd}
                          onChange={(event) => updateDraft(shop.id, "scheduleWindowEnd", event.target.value)}
                        />
                      </Field>
                      <Field id={`${panelId}-jitter`} label="Jitter (minutes)" hint="Spreads shop starts to avoid a burst.">
                        <Input
                          id={`${panelId}-jitter`}
                          type="number"
                          min={0}
                          max={180}
                          value={draft.scheduleJitterMinutes}
                          onChange={(event) => updateDraft(shop.id, "scheduleJitterMinutes", Number(event.target.value))}
                        />
                      </Field>
                      <Field id={`${panelId}-retries`} label="Max retries">
                        <Input
                          id={`${panelId}-retries`}
                          type="number"
                          min={0}
                          max={10}
                          value={draft.scheduleMaxRetries}
                          onChange={(event) => updateDraft(shop.id, "scheduleMaxRetries", Number(event.target.value))}
                        />
                      </Field>
                      <Field id={`${panelId}-backoff`} label="Backoff (minutes)">
                        <Input
                          id={`${panelId}-backoff`}
                          type="number"
                          min={1}
                          max={1440}
                          value={draft.scheduleBackoffMinutes}
                          onChange={(event) => updateDraft(shop.id, "scheduleBackoffMinutes", Number(event.target.value))}
                        />
                      </Field>
                      <Field id={`${panelId}-priority`} label="Priority" hint="Higher priority runs first.">
                        <Input
                          id={`${panelId}-priority`}
                          type="number"
                          min={0}
                          max={100}
                          value={draft.schedulePriority}
                          onChange={(event) => updateDraft(shop.id, "schedulePriority", Number(event.target.value))}
                        />
                      </Field>
                      <Field id={`${panelId}-proof-limit`} label="Proof limit" hint="Maximum evidence items to retain per run.">
                        <Input
                          id={`${panelId}-proof-limit`}
                          type="number"
                          min={0}
                          max={20}
                          value={draft.scheduleProofLimit}
                          onChange={(event) => updateDraft(shop.id, "scheduleProofLimit", Number(event.target.value))}
                        />
                      </Field>
                      <Field id={`${panelId}-max-items`} label="Max items" hint="Stops an unexpectedly large crawl.">
                        <Input
                          id={`${panelId}-max-items`}
                          type="number"
                          min={1}
                          max={500}
                          value={draft.scheduleMaxItems}
                          onChange={(event) => updateDraft(shop.id, "scheduleMaxItems", Number(event.target.value))}
                        />
                      </Field>
                    </div>

                    {error ? <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p> : null}

                    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                      <p className="mr-auto text-[11px] text-muted-foreground">Changes apply to the next scheduler cycle.</p>
                      <Button type="submit" size="sm" disabled={isSaving}>
                        {isSaving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                        {isSaving ? "Saving…" : "Save schedule"}
                      </Button>
                    </div>
                  </form>
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
      <AdminRecordDialog
        open={Boolean(editingShop)}
        onOpenChange={(open) => !open && setEditingShop(null)}
        title={editingShop ? `Edit ${editingShop.name} schedule` : "Edit schedule"}
        description="Configure every scheduler setting for this shop."
        value={(editingShop ? drafts[editingShop.id] : draftFromShop(shops[0] ?? { id: "", name: "", flag: "", syncEnabled: true, syncIntervalHours: 24, scheduleTimezone: "Asia/Dhaka", scheduleWindowStart: "00:00", scheduleWindowEnd: "23:59", scheduleJitterMinutes: 15, scheduleMaxRetries: 3, scheduleBackoffMinutes: 30, schedulePriority: 50, scheduleProofLimit: 2, scheduleMaxItems: 80, nextSyncAt: null })) as unknown as Record<string, unknown>}
        fields={[
          { key: "syncEnabled", label: "Automatic updates", type: "checkbox" },
          { key: "scheduleTimezone", label: "Time zone" },
          { key: "syncIntervalHours", label: "Interval (hours)", type: "number" },
          { key: "scheduleWindowStart", label: "Window starts" },
          { key: "scheduleWindowEnd", label: "Window ends" },
          { key: "scheduleJitterMinutes", label: "Jitter (minutes)", type: "number" },
          { key: "scheduleMaxRetries", label: "Max retries", type: "number" },
          { key: "scheduleBackoffMinutes", label: "Backoff (minutes)", type: "number" },
          { key: "schedulePriority", label: "Priority", type: "number" },
          { key: "scheduleProofLimit", label: "Proof limit", type: "number" },
          { key: "scheduleMaxItems", label: "Max items", type: "number" },
        ]}
        onChange={(key, value) => { if (editingShop) updateDraft(editingShop.id, key as keyof ScheduleDraft, value as never); }}
        onSubmit={() => editingShop ? saveShop(editingShop) : undefined}
        submitLabel="Save schedule"
        busy={savingShopId === editingShop?.id}
      />
    </div>
  );
}
