"use client";

import { useState } from "react";
import Link from "next/link";
import { Bot, CheckCircle2, ChevronDown, ChevronRight, Headset, Loader2, Mail, Send, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { TicketStatusBadge } from "@/components/site/support-view";
import { useUrlState } from "@/hooks/use-url-state";
import { AdminListControls, useAdminSelection } from "@/components/admin/admin-list-controls";
import { AdminRecordDialog, type AdminRecordField } from "@/components/admin/admin-record-dialog";

// Admin support console — tickets plus the durable email delivery audit trail.
type AdminTicket = {
  id: string;
  name: string;
  email: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  source: string;
  page: string | null;
  createdAt: string;
  updatedAt: string;
  messages: { id: string; sender: string; senderName: string; body: string; emailed?: boolean; createdAt: string }[];
};

type EmailRow = {
  id: string;
  to: string;
  subject: string;
  body: string;
  kind: string;
  status: string;
  attempts?: number;
  lastAttemptAt?: string | null;
  error?: string | null;
  createdAt: string;
};

const FILTERS = [
  { value: "ACTIVE", label: "Needs attention", statuses: ["OPEN", "USER_REPLY"] },
  { value: "STAFF_REPLY", label: "Waiting on user", statuses: ["STAFF_REPLY"] },
  { value: "RESOLVED", label: "Resolved / closed", statuses: ["RESOLVED", "CLOSED"] },
  { value: "ALL", label: "All", statuses: [] },
] as const;

export function SupportConsole({ tickets, emails }: { tickets: AdminTicket[]; emails?: EmailRow[] }) {
  const { toast } = useToast();
  const [view, setView] = useUrlState("view", "tickets", ["tickets", "emails"] as const);
  const [filter, setFilter] = useUrlState(
    "queue",
    "ACTIVE",
    ["ACTIVE", "STAFF_REPLY", "RESOLVED", "ALL"] as const,
  );
  const [editing, setEditing] = useState<AdminTicket | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const active = FILTERS.find((f) => f.value === filter) ?? FILTERS[0];
  const list = active.statuses.length
    ? tickets.filter((ticket) => (active.statuses as readonly string[]).includes(ticket.status))
    : tickets;
  const selection = useAdminSelection(list.map((t) => t.id));
  const bulk = async (action: string) => { setBusy("bulk"); try { await Promise.all([...selection.selectedIds].map((id) => fetch(`/api/tickets/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: action }) }))); selection.clear(); window.location.reload(); } finally { setBusy(null); } };
  const saveEditing = async () => { if (!editing) return; setBusy(editing.id || "new"); try { const endpoint = editing.id ? `/api/tickets/${editing.id}` : "/api/admin/tickets"; const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...editing, reply: editing.id ? (drafts[editing.id] || undefined) : undefined }) }); const json = await res.json(); if (!res.ok) throw new Error(json.error ?? "Failed"); setEditing(null); if (editing.id) setDrafts((d) => ({ ...d, [editing.id]: "" })); window.location.reload(); } catch (e) { toast({ title: "Could not update ticket", description: (e as Error).message, variant: "destructive" }); } finally { setBusy(null); } };
  const ticketFields: AdminRecordField<AdminTicket>[] = [{ key: "name", label: "Requester name" }, { key: "email", label: "Email", type: "email" }, { key: "subject", label: "Subject" }, { key: "category", label: "Category" }, { key: "priority", label: "Priority", type: "select", options: ["LOW", "NORMAL", "HIGH"].map((v) => ({ value: v, label: v })) }, { key: "status", label: "Status", type: "select", options: ["OPEN", "STAFF_REPLY", "USER_REPLY", "RESOLVED", "CLOSED"].map((v) => ({ value: v, label: v })) }, { key: "source", label: "Source" }, { key: "page", label: "Page" }];

  const sendReply = async (t: AdminTicket, extra?: { status?: string; priority?: string }) => {
    const reply = (drafts[t.id] ?? "").trim();
    if (!reply && !extra?.status && !extra?.priority) return;
    setBusy(t.id);
    try {
      const res = await fetch(`/api/tickets/${t.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reply: reply || undefined, ...extra }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      const deliveryNote = json.emailStatus === "SENT"
        ? "Email delivered."
        : json.emailStatus === "QUEUED"
          ? "Email queued until delivery is available."
          : json.emailStatus === "FAILED"
            ? "Email delivery failed; the outbox records the failure."
            : "No email was requested.";
      toast({
        title: reply ? "Reply saved" : "Ticket updated",
        description: reply ? deliveryNote : `Status: ${json.status.toLowerCase()}`,
        variant: json.emailStatus === "FAILED" ? "destructive" : undefined,
      });
      setDrafts((d) => ({ ...d, [t.id]: "" }));
      window.location.reload();
    } catch (err) {
      toast({ title: "Could not send", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const counts = {
    ACTIVE: tickets.filter((t) => ["OPEN", "USER_REPLY"].includes(t.status)).length,
    STAFF_REPLY: tickets.filter((t) => t.status === "STAFF_REPLY").length,
    RESOLVED: tickets.filter((t) => ["RESOLVED", "CLOSED"].includes(t.status)).length,
    ALL: tickets.length,
  };

  return (
    <div className="space-y-3">
      {/* top view toggle: tickets | email outbox */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 overflow-hidden rounded-full border bg-card p-0.5" role="tablist" aria-label="Support views">
          <button
            role="tab"
            id="support-tickets-tab"
            aria-selected={view === "tickets"}
            aria-controls="support-tickets-panel"
            tabIndex={view === "tickets" ? 0 : -1}
            onKeyDown={(event) => { if (event.key === "ArrowRight") setView("emails"); if (event.key === "ArrowLeft") setView("emails"); }}
            onClick={() => setView("tickets")}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium",
              view === "tickets" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
            )}
          >
            <Headset className="size-3.5" /> Tickets
            <span className={cn("rounded-full px-1.5 text-[10px] font-bold", view === "tickets" ? "bg-primary-foreground/20" : "bg-muted")}>
              {tickets.length}
            </span>
          </button>
          <button
            role="tab"
            id="support-emails-tab"
            aria-selected={view === "emails"}
            aria-controls="support-emails-panel"
            tabIndex={view === "emails" ? 0 : -1}
            onKeyDown={(event) => { if (event.key === "ArrowLeft") setView("tickets"); if (event.key === "ArrowRight") setView("tickets"); }}
            onClick={() => setView("emails")}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium",
              view === "emails" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
            )}
          >
            <Mail className="size-3.5" /> Email outbox
            <span className={cn("rounded-full px-1.5 text-[10px] font-bold", view === "emails" ? "bg-primary-foreground/20" : "bg-muted")}>
              {emails?.length ?? 0}
            </span>
          </button>
        </div>
        <span className="text-[11px] text-muted-foreground">
          {view === "tickets" ? "staff replies always notify in-app; email follows its delivery status" : "queued, sent and failed delivery attempts"}
        </span>
      </div>

      {view === "emails" ? (
        <div id="support-emails-panel" role="tabpanel" aria-labelledby="support-emails-tab"><EmailOutbox emails={emails ?? []} /></div>
      ) : (
        <div id="support-tickets-panel" role="tabpanel" aria-labelledby="support-tickets-tab">
        <>
      {/* filter chips */}
      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setFilter(f.value)}
            aria-pressed={filter === f.value}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold",
              filter === f.value ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-accent"
            )}
          >
            {f.label}
            <span className={cn(
              "rounded-full px-1.5 text-[10px] font-bold",
              filter === f.value ? "bg-primary-foreground/20" : "bg-muted"
            )}>
              {counts[f.value as keyof typeof counts]}
            </span>
          </button>
        ))}
      </div>

      <AdminListControls selectedCount={selection.selectedCount} totalCount={list.length} allSelected={selection.allSelected} partiallySelected={selection.partiallySelected} onToggleAll={selection.toggleAll} onClear={selection.clear} busy={busy != null} addLabel="Add ticket" onAdd={() => setEditing({ id: "", name: "", email: "", subject: "", category: "QUESTION", priority: "NORMAL", status: "OPEN", source: "SUPPORT", page: null, createdAt: "", updatedAt: "", messages: [] })} actions={[{ value: "RESOLVED", label: "Resolve" }, { value: "CLOSED", label: "Close" }, { value: "OPEN", label: "Re-open" }]} onBulkAction={bulk} />

      {list.length ? (
        <ul className="space-y-2">
          {list.map((t) => {
            const open = false;
            const last = t.messages[t.messages.length - 1];
            return (
              <li key={t.id} className={cn("rounded-xl border bg-card", open && "shadow-sm")}>
                {/* row */}
                <div className="flex items-center gap-2 px-3.5">
                <input type="checkbox" checked={selection.isSelected(t.id)} onChange={() => selection.toggle(t.id)} aria-label={`Select ${t.subject}`} className="size-4 shrink-0" />
                <button
                  onClick={() => setEditing(t)}
                  className="flex w-full items-center gap-3 px-3.5 py-3 text-left"
                  aria-expanded={open}
                >
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[13px] font-semibold">{t.subject}</span>
                      <TicketStatusBadge status={t.status} />
                      {t.source === "CHATBOT" ? (
                        <span className="flex items-center gap-0.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                          <Bot className="size-2.5" /> from chat
                        </span>
                      ) : null}
                      {t.priority === "HIGH" ? (
                        <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">high</span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                      {t.name} ({t.email}) · {t.category.toLowerCase()} · #{t.id.slice(-8).toUpperCase()} · updated {timeAgo(t.updatedAt)}
                    </span>
                    {!open && last ? (
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground/80">
                        {last.sender === "STAFF" ? "↩ " : ""}
                        {last.body}
                      </span>
                    ) : null}
                  </span>
                </button></div>

                {/* thread */}
                {open ? (
                  <div className="border-t px-3.5 py-3">
                    <ol className="mb-3 space-y-2">
                      {t.messages.map((m) => (
                        <li
                          key={m.id}
                          className={cn(
                            "rounded-xl p-2.5",
                            m.sender === "STAFF" ? "bg-primary/5" : m.sender === "BOT" ? "bg-violet-50 dark:bg-violet-950/20" : "bg-muted/60"
                          )}
                        >
                          <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                            {m.sender === "STAFF" ? <Headset className="size-3" /> : m.sender === "BOT" ? <Bot className="size-3" /> : <UserRound className="size-3" />}
                            {m.senderName} <span className="font-normal">· {timeAgo(m.createdAt)}</span>
                          </p>
                          <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{m.body}</p>
                        </li>
                      ))}
                    </ol>

                    {/* reply + controls */}
                    <div className="space-y-2 rounded-xl border p-2.5">
                      <Textarea
                        rows={2}
                        placeholder="Reply to the requester…"
                        value={drafts[t.id] ?? ""}
                        onChange={(e) => setDrafts((d) => ({ ...d, [t.id]: e.target.value }))}
                        maxLength={4000}
                        aria-label={`Reply to ${t.subject}`}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" className="rounded-full" disabled={busy === t.id || !(drafts[t.id] ?? "").trim()} onClick={() => sendReply(t)}>
                          {busy === t.id ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Reply
                        </Button>
                        <Select
                          value={t.priority}
                          onValueChange={(v) => sendReply(t, { priority: v })}
                        >
                          <SelectTrigger className="h-8 w-28 rounded-full text-xs" aria-label="Priority"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="LOW">Low</SelectItem>
                            <SelectItem value="NORMAL">Normal</SelectItem>
                            <SelectItem value="HIGH">High</SelectItem>
                          </SelectContent>
                        </Select>
                        {t.status !== "RESOLVED" ? (
                          <Button size="sm" variant="outline" className="rounded-full" disabled={busy === t.id} onClick={() => sendReply(t, { status: "RESOLVED" })}>
                            <CheckCircle2 className="mr-1 size-3.5" /> Resolve
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" className="rounded-full" disabled={busy === t.id} onClick={() => sendReply(t, { status: "OPEN" })}>
                            Re-open
                          </Button>
                        )}
                        <Link href={`/support/${t.id}`} className="ml-auto text-[11px] font-semibold text-primary hover:underline">
                          full view →
                        </Link>
                      </div>
                      {t.page ? <p className="truncate text-[10px] text-muted-foreground">from page: {t.page}</p> : null}
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          Nothing in “{active.label}” — inbox zero 🎉
        </p>
      )}
      <AdminRecordDialog open={editing != null} onOpenChange={(open) => !open && setEditing(null)} title={editing ? `Ticket: ${editing.subject}` : "Ticket"} description="Edit all ticket fields, reply, priority and status." value={(editing ?? {}) as AdminTicket} fields={ticketFields} onChange={(key, value) => setEditing((current) => current ? { ...current, [key]: value } : current)} onSubmit={saveEditing} submitLabel="Save ticket" busy={busy != null}>
        {editing ? <Textarea rows={4} placeholder="Reply to requester (optional)" value={drafts[editing.id] ?? ""} onChange={(e) => setDrafts((d) => ({ ...d, [editing.id]: e.target.value }))} maxLength={4000} /> : null}
      </AdminRecordDialog>
        </>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Email outbox — durable delivery audit trail for SMTP and email API attempts.
// ---------------------------------------------------------------------------
const KIND_META: Record<string, { label: string; cls: string }> = {
  TICKET: { label: "ticket", cls: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300" },
  DIGEST: { label: "weekly digest", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" },
  TARGET: { label: "target alert", cls: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300" },
  CLAIM: { label: "claim", cls: "bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300" },
  SYSTEM: { label: "system", cls: "bg-muted text-muted-foreground" },
};

function EmailOutbox({ emails }: { emails: EmailRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!emails.length) {
    return (
      <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
        No email attempts yet — ticket replies, digests and target alerts will appear here.
      </p>
    );
  }
  return (
    <ul className="space-y-1.5">
      {emails.map((e) => {
        const kind = KIND_META[e.kind] ?? KIND_META.SYSTEM;
        const isOpen = open === e.id;
        return (
          <li key={e.id} className="rounded-xl border bg-card">
            <button
              onClick={() => setOpen(isOpen ? null : e.id)}
              className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left"
              aria-expanded={isOpen}
            >
              {isOpen ? <ChevronDown className="size-4 shrink-0 text-muted-foreground" /> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-[13px] font-semibold">{e.subject}</span>
                  <span className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase", kind.cls)}>{kind.label}</span>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[9px] font-bold uppercase text-muted-foreground">{e.status}</span>
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                  to {e.to} · {timeAgo(e.createdAt)}{e.attempts ? ` · ${e.attempts} attempt${e.attempts === 1 ? "" : "s"}` : ""}
                </span>
              </span>
            </button>
            {isOpen ? (
              <div className="border-t px-3.5 py-3">
                {e.error ? <p className="mb-2 rounded-md bg-destructive/10 px-2.5 py-2 text-xs text-destructive">Last error: {e.error}</p> : null}
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/90">{e.body}</p>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
