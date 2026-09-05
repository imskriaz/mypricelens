"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  LifeBuoy, Loader2, Send, Bot, ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { GuestFields, OtpInlineChallenge, type GuestState, emptyGuest } from "./guest-fields";

// ---------------------------------------------------------------------------
// Support & tickets — public side. Guests confirm email ownership on submit
// (same passwordless flow as everywhere); the thread then lives under /me-style
// tracking at /support.
// ---------------------------------------------------------------------------

const CATEGORIES = [
  { value: "QUESTION", label: "Question — how something works" },
  { value: "PRICING", label: "Pricing — wrong or missing price" },
  { value: "BUG", label: "Bug — something broken" },
  { value: "ACCOUNT", label: "Account / sign-in trouble" },
  { value: "PARTNERSHIP", label: "Partnership / provider listing" },
  { value: "OTHER", label: "Something else" },
];

export function NewTicketForm({
  signedIn,
  page,
}: {
  signedIn: boolean;
  page: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [guest, setGuest] = useState<GuestState>(emptyGuest);
  const [form, setForm] = useState({ subject: "", category: "QUESTION", priority: "NORMAL", message: "" });
  const [busy, setBusy] = useState(false);
  const [otp, setOtp] = useState<{ email: string; devCode: string | null; code: string } | null>(null);
  const [done, setDone] = useState<{ id: string; accountCreated: boolean } | null>(null);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...form,
          ...(signedIn ? {} : { name: guest.name, email: guest.email, phone: guest.phone }),
          page,
        }),
      });
      const json = await res.json();
      if (json.otpRequired) {
        setOtp({ email: json.email, devCode: json.devCode ?? null, code: "" });
        toast({ title: "Confirm your email", description: json.devCode ? `Demo account development code: ${json.devCode}` : "Enter the emailed code to finish opening the ticket." });
        return;
      }
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setDone({ id: json.id, accountCreated: Boolean(json.accountCreated) });
      toast({
        title: "Ticket opened",
        description: "Our humans answer during business hours — you'll get a notification here when they reply.",
      });
      router.refresh();
    } catch (err) {
      toast({ title: "Could not open ticket", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async () => {
    if (!otp || otp.code.length !== 6) return;
    setBusy(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: otp.email, code: otp.code }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setOtp(null);
      await submit();
    } catch (err) {
      toast({ title: "Code didn't match", description: (err as Error).message, variant: "destructive" });
      setOtp((o) => (o ? { ...o, code: "" } : o));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border p-8 text-center">
        <LifeBuoy className="size-10 text-primary" />
        <h2 className="text-lg font-bold">Ticket #{done.id.slice(-8).toUpperCase()} is open</h2>
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
          You&apos;ll get an in-site notification when our team replies. {done.accountCreated
            ? "Your account was created and you're signed in, so the thread is tracked for you. "
            : "The thread is tracked under your account. "}
          <Link href={`/support/${done.id}`} className="font-semibold text-primary hover:underline">View the ticket →</Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          <LifeBuoy className="size-4 text-primary" /> Open a ticket
        </h2>
        <span className="text-[11px] text-muted-foreground">humans answer · usually within a day</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="tk-subject">Subject *</Label>
          <Input
            id="tk-subject" placeholder="e.g. Wrong onion price at Chaldal"
            value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required maxLength={160}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="tk-category">Type</Label>
            <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
              <SelectTrigger id="tk-category" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="tk-priority">Priority</Label>
            <Select value={form.priority} onValueChange={(v) => setForm({ ...form, priority: v })}>
              <SelectTrigger id="tk-priority" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="LOW">Low</SelectItem>
                <SelectItem value="NORMAL">Normal</SelectItem>
                <SelectItem value="HIGH">High — urgent</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {!signedIn ? <GuestFields guest={guest} setGuest={setGuest} idPrefix="tk" /> : null}
      {otp ? (
        <OtpInlineChallenge
          email={otp.email} code={otp.code}
          setCode={(v) => setOtp((o) => (o ? { ...o, code: v } : o))}
          busy={busy} onVerify={verifyOtp} onCancel={() => setOtp(null)} devCode={otp.devCode} idPrefix="tk-oc"
        />
      ) : null}

      <div className="space-y-1">
        <Label htmlFor="tk-message">What happened? *</Label>
        <Textarea
          id="tk-message" rows={4}
          placeholder="Share the details — links, what you expected, what you saw…"
          value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required maxLength={4000}
        />
      </div>

      <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
        <p className="max-w-sm text-[11px] leading-relaxed text-muted-foreground">
          {signedIn
            ? "Filed under your account — replies arrive in your notifications."
            : "Filing under your email — an account is created (one code, no password) so you can track replies."}
        </p>
        <Button type="submit" disabled={busy} className="rounded-full">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Open ticket
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// My tickets — compact rows
// ---------------------------------------------------------------------------
type TicketRow = {
  id: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  source: string;
  createdAt: string;
  updatedAt: string;
  replies: number;
};

export function MyTickets({ tickets, emptyHint }: { tickets: TicketRow[]; emptyHint?: string }) {
  if (!tickets.length) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-8 text-center">
        <LifeBuoy className="size-7 text-muted-foreground" />
        <p className="text-sm font-medium">No tickets yet</p>
        <p className="max-w-sm text-xs text-muted-foreground">
          {emptyHint ?? "When you open one, it appears here with its full reply thread."}
        </p>
      </div>
    );
  }

  return (
    <ul className="space-y-1.5">
      {tickets.map((t) => (
        <li key={t.id}>
          <Link
            href={`/support/${t.id}`}
            className="flex items-center gap-3 rounded-xl border p-3 hover:bg-accent"
          >
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-[13px] font-semibold">{t.subject}</span>
                <TicketStatusBadge status={t.status} />
                {t.source === "CHATBOT" ? (
                  <span className="flex items-center gap-0.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                    <Bot className="size-2.5" /> from chat
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                #{t.id.slice(-8).toUpperCase()} · {t.category.toLowerCase()} · updated {timeAgo(t.updatedAt)}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
              {t.replies > 0 ? <span className="rounded-full bg-muted px-2 py-0.5 font-semibold">{t.replies} repl{t.replies === 1 ? "y" : "ies"}</span> : null}
              <ChevronRight className="size-4" />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function TicketStatusBadge({ status, className }: { status: string; className?: string }) {
  const map: Record<string, string> = {
    OPEN: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    STAFF_REPLY: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
    USER_REPLY: "bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300",
    RESOLVED: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
    CLOSED: "bg-muted text-muted-foreground",
  };
  const label: Record<string, string> = {
    OPEN: "open",
    STAFF_REPLY: "staff replied",
    USER_REPLY: "you replied",
    RESOLVED: "resolved",
    CLOSED: "closed",
  };
  return (
    <span className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase", map[status] ?? map.OPEN, className)}>
      {label[status] ?? status.toLowerCase()}
    </span>
  );
}
