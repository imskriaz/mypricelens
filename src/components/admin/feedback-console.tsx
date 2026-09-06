"use client";

import { useCallback, useEffect, useState } from "react";
import { Flag, Loader2, MessageSquareHeart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UrlTabs } from "@/components/ui/url-tabs";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AdminListControls, useAdminSelection } from "@/components/admin/admin-list-controls";
import { AdminRecordDialog, type AdminRecordField } from "@/components/admin/admin-record-dialog";

type FeedbackRow = {
  id: string;
  userName: string | null;
  email: string | null;
  kind: string;
  message: string;
  page: string | null;
  status: string;
  createdAt: string;
};

type ReportRow = {
  id: string;
  targetId?: string;
  reporterName: string | null;
  targetType: string;
  targetLabel: string;
  targetSlug: string | null;
  reason: string;
  note: string | null;
  status: string;
  createdAt: string;
};

const KIND_STYLE: Record<string, string> = {
  IDEA: "bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300",
  BUG: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
  PRAISE: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
  OTHER: "bg-muted text-muted-foreground",
};

const REASON_LABEL: Record<string, string> = {
  wrong_price: "Wrong price",
  outdated: "Outdated",
  spam: "Spam",
  offensive: "Offensive",
  other: "Other",
};

export function FeedbackConsole() {
  const { toast } = useToast();
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<(FeedbackRow & { _kind?: "feedback" }) | (ReportRow & { _kind?: "report" }) | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/feedback");
      const json = await res.json();
      setFeedback(json.feedback ?? []);
      setReports(json.reports ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const triage = async (kind: "feedback" | "report", id: string, status: string) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/admin/feedback", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, id, status }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      toast({ title: `Marked ${status.toLowerCase()}` });
      load();
    } catch (e) {
      toast({ title: "Could not update", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const openCount = reports.filter((r) => r.status === "OPEN").length;
  const newCount = feedback.filter((f) => f.status === "NEW").length;
  const feedbackSelection = useAdminSelection(feedback.map((f) => f.id));
  const reportSelection = useAdminSelection(reports.map((r) => r.id));
  const bulk = async (kind: "feedback" | "report", ids: Set<string>, status: string, clear: () => void) => { setBusyId("bulk"); try { await Promise.all([...ids].map((id) => triage(kind, id, status))); clear(); } finally { setBusyId(null); } };
  const save = async () => { if (!editing) return; const kind = "_kind" in editing && editing._kind ? editing._kind : ("message" in editing ? "feedback" : "report"); setBusyId(editing.id); try { const res = await fetch("/api/admin/feedback", { method: editing.id ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...editing, kind, kindValue: "message" in editing ? editing.kind : undefined }) }); const json = await res.json(); if (!res.ok) throw new Error(json.error ?? "Save failed"); toast({ title: editing.id ? "Updated" : "Added" }); setEditing(null); await load(); } catch (e) { toast({ title: "Could not save", description: (e as Error).message, variant: "destructive" }); } finally { setBusyId(null); } };
  const feedbackFields: AdminRecordField<FeedbackRow>[] = [{ key: "kind", label: "Kind", type: "select", options: ["IDEA", "BUG", "PRAISE", "OTHER"].map((v) => ({ value: v, label: v })) }, { key: "message", label: "Message", type: "textarea" }, { key: "email", label: "Email", type: "email" }, { key: "page", label: "Page" }, { key: "status", label: "Status", type: "select", options: ["NEW", "REVIEWED", "DONE"].map((v) => ({ value: v, label: v })) }];
  const reportFields: AdminRecordField<ReportRow>[] = [{ key: "targetType", label: "Target type" }, { key: "targetId", label: "Target id" }, { key: "targetLabel", label: "Target" }, { key: "reason", label: "Reason" }, { key: "note", label: "Note", type: "textarea" }, { key: "status", label: "Status", type: "select", options: ["OPEN", "RESOLVED", "DISMISSED"].map((v) => ({ value: v, label: v })) }];

  return (
    <UrlTabs defaultValue="feedback" values={["feedback", "reports"]} param="view" className="space-y-4">
      <TabsList className="h-10 rounded-full p-1">
        <TabsTrigger value="feedback" className="rounded-full px-4 text-[13px] font-medium">
          <MessageSquareHeart className="mr-1.5 size-3.5" /> Feedback
          {newCount ? <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">{newCount}</span> : null}
        </TabsTrigger>
        <TabsTrigger value="reports" className="rounded-full px-4 text-[13px] font-medium">
          <Flag className="mr-1.5 size-3.5" /> Content reports
          {openCount ? <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">{openCount}</span> : null}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="feedback" className="space-y-0">
        <AdminListControls selectedCount={feedbackSelection.selectedCount} totalCount={feedback.length} allSelected={feedbackSelection.allSelected} partiallySelected={feedbackSelection.partiallySelected} onToggleAll={feedbackSelection.toggleAll} onClear={feedbackSelection.clear} busy={busyId != null} addLabel="Add feedback" onAdd={() => setEditing({ id: "", userName: null, email: "", kind: "IDEA", message: "", page: "", status: "NEW", createdAt: new Date().toISOString(), _kind: "feedback" })} actions={[{ value: "REVIEWED", label: "Mark reviewed" }, { value: "DONE", label: "Mark done" }, { value: "NEW", label: "Re-open" }]} onBulkAction={(a) => bulk("feedback", feedbackSelection.selectedIds, a, feedbackSelection.clear)} />
        {loading ? (
          <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</p>
        ) : feedback.length ? (
          <ul className="space-y-2">
            {feedback.map((f) => (
              <li key={f.id} className={cn("rounded-xl border bg-card p-3.5", f.status === "DONE" && "opacity-60")} onClick={() => setEditing({ ...f, _kind: "feedback" })}>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="checkbox" checked={feedbackSelection.isSelected(f.id)} onChange={() => feedbackSelection.toggle(f.id)} onClick={(e) => e.stopPropagation()} aria-label={`Select feedback`} className="size-4" />
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", KIND_STYLE[f.kind] ?? KIND_STYLE.OTHER)}>
                    {f.kind}
                  </span>
                  <span className="text-xs font-medium">{f.userName ?? f.email ?? "Anonymous"}</span>
                  {f.userName && f.email ? <span className="text-[11px] text-muted-foreground">({f.email})</span> : null}
                  <span className="text-[11px] text-muted-foreground">· {timeAgo(f.createdAt)}</span>
                  {f.page ? <span className="max-w-40 truncate rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground" title={f.page}>via {f.page}</span> : null}
                  <span className={cn(
                    "ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                    f.status === "NEW" ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                      : f.status === "REVIEWED" ? "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300"
                      : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                  )}>
                    {f.status}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{f.message}</p>
                <p className="mt-2 text-right text-[11px] font-medium text-primary">Click to open and manage</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">No feedback yet.</p>
        )}
      </TabsContent>

      <TabsContent value="reports" className="space-y-0">
        <AdminListControls selectedCount={reportSelection.selectedCount} totalCount={reports.length} allSelected={reportSelection.allSelected} partiallySelected={reportSelection.partiallySelected} onToggleAll={reportSelection.toggleAll} onClear={reportSelection.clear} busy={busyId != null} addLabel="Add report" onAdd={() => setEditing({ id: "", reporterName: null, targetType: "PRODUCT", targetLabel: "", targetSlug: null, reason: "other", note: "", status: "OPEN", createdAt: new Date().toISOString(), _kind: "report" })} actions={[{ value: "RESOLVED", label: "Resolve" }, { value: "DISMISSED", label: "Dismiss" }, { value: "OPEN", label: "Re-open" }]} onBulkAction={(a) => bulk("report", reportSelection.selectedIds, a, reportSelection.clear)} />
        {loading ? (
          <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</p>
        ) : reports.length ? (
          <ul className="space-y-2">
            {reports.map((r) => (
              <li key={r.id} className={cn("rounded-xl border bg-card p-3.5", r.status !== "OPEN" && "opacity-60")} onClick={() => setEditing({ ...r, _kind: "report" })}>
                <div className="flex flex-wrap items-center gap-2">
                  <input type="checkbox" checked={reportSelection.isSelected(r.id)} onChange={() => reportSelection.toggle(r.id)} onClick={(e) => e.stopPropagation()} aria-label={`Select report`} className="size-4" />
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                    {REASON_LABEL[r.reason] ?? r.reason}
                  </span>
                  <span className="text-[11px] font-medium text-muted-foreground">on {r.targetType.toLowerCase().replace("_", " ")}</span>
                  <span className="text-[11px] text-muted-foreground">· by {r.reporterName ?? "guest"} · {timeAgo(r.createdAt)}</span>
                  <span className={cn(
                    "ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                    r.status === "OPEN" ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                      : r.status === "RESOLVED" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-muted text-muted-foreground"
                  )}>
                    {r.status}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-medium">{r.targetLabel}</p>
                {r.note ? <p className="mt-1 text-xs text-muted-foreground">“{r.note}”</p> : null}
                <div className="mt-2 flex flex-wrap justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                  {r.targetSlug ? (
                    <a
                      href={r.targetType === "SHOP" ? "/admin/shops" : `/bd/marketplace/products/${r.targetSlug}`}
                      target={r.targetType === "SHOP" ? undefined : "_blank"}
                      rel="noreferrer"
                      className="flex h-7 items-center rounded-full border bg-card px-3 text-xs font-medium hover:bg-accent"
                    >
                      {r.targetType === "SHOP" ? "Open shops" : "View product ↗"}
                    </a>
                  ) : null}
                  <span className="text-[11px] font-medium text-primary">Click row to manage</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">No content reports — all clear.</p>
        )}
      </TabsContent>
      <AdminRecordDialog open={editing != null} onOpenChange={(open) => !open && setEditing(null)} title={editing && "message" in editing ? (editing.id ? "Edit feedback" : "Add feedback") : (editing?.id ? "Edit report" : "Add report")} value={(editing ?? {}) as never} fields={(editing && "message" in editing ? feedbackFields : reportFields) as never} onChange={(key, value) => setEditing((current) => current ? { ...current, [key]: value } : current)} onSubmit={save} busy={busyId != null} />
    </UrlTabs>
  );
}
