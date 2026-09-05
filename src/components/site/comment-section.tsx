"use client";

import { useState } from "react";
import Link from "next/link";
import { Flag, Loader2, MessageCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { timeAgo } from "@/lib/format";
import { GuestFields, OtpInlineChallenge, emptyGuest, type GuestState } from "./guest-fields";
import type { ActivityActor, ActivitySocialSummary } from "@/lib/activity-social";
import { SocialIdentityPicker } from "./social-identity-picker";
import { useSelectedActivityActor } from "./social-identity-store";
import { ActivitySocialActions } from "./activity-social-actions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type CommentItem = { id: string; actor: ActivityActor; body: string; createdAt: string; summary: ActivitySocialSummary };

// Community comment thread for a product page. Guests can comment — an account
// is created (passwordless) and they are signed in on submit. Every comment
// can be flagged. `embedded` renders without the outer card chrome (used when
// mounted inside the product page's tabbed community section).
export function CommentSection({
  productId,
  initialComments,
  signedIn,
  embedded = false,
  countrySlug,
  actors,
}: {
  productId: string;
  initialComments: CommentItem[];
  signedIn: boolean;
  embedded?: boolean;
  countrySlug: string;
  actors: ActivityActor[];
}) {
  const { toast } = useToast();
  const [comments, setComments] = useState<CommentItem[]>(initialComments);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [guest, setGuest] = useState<GuestState>(emptyGuest);
  const [otp, setOtp] = useState<{ email: string; devCode: string | null; code: string } | null>(null);
  const actor = useSelectedActivityActor(countrySlug, actors);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = body.trim();
    if (text.length < 2) {
      toast({ title: "Write a little more", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, body: text, actorType: actor?.type, actorId: actor?.id, ...(signedIn ? {} : guest) }),
      });
      const json = await res.json();
      if (json.otpRequired) {
        setOtp({ email: json.email, devCode: json.devCode ?? null, code: "" });
        toast({ title: "Confirm your email", description: json.devCode ? `Demo account development code: ${json.devCode}` : "We sent a one-time code — enter it to post your comment." });
        return;
      }
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setComments((prev) => [{ ...json.comment, summary: { comments: 0, reactions: { LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: [] } }, ...prev]);
      setBody("");
      setGuest(emptyGuest);
      setOtp(null);
      toast({
        title: json.accountCreated ? "Comment posted — account confirmed!" : "Comment posted",
        description: json.accountCreated ? `We signed you in as ${guest.email}.` : undefined,
      });
    } catch (err) {
      toast({ title: "Could not post", description: (err as Error).message, variant: "destructive" });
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

  return (
    <section className={embedded ? undefined : "rounded-2xl border p-4"}>
      {embedded ? null : (
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
            <MessageCircle className="size-4 text-primary" /> Discussion
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
              {comments.length}
            </span>
          </h2>
          <span className="text-[11px] text-muted-foreground">questions, stock sightings, tips</span>
        </div>
      )}

      <form onSubmit={submit} className={embedded ? "mt-1 space-y-3" : "mt-3 space-y-3"}>
        <Textarea
          rows={2}
          placeholder={signedIn ? "Share what you know about this product…" : "Ask or share — no account needed to start…"}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={600}
          aria-label="Write a comment"
        />
        {!signedIn && !otp ? <GuestFields guest={guest} setGuest={setGuest} idPrefix="cm" /> : null}
        {signedIn ? <SocialIdentityPicker countrySlug={countrySlug} actors={actors} /> : null}
        {otp ? (
          <OtpInlineChallenge
            email={otp.email}
            code={otp.code}
            setCode={(v) => setOtp((o) => (o ? { ...o, code: v } : o))}
            busy={busy}
            onVerify={verifyOtp}
            onCancel={() => setOtp(null)}
            devCode={otp.devCode}
            idPrefix="cm-oc"
          />
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">{body.length}/600 · be kind &amp; factual</span>
          <Button type="submit" size="sm" disabled={busy} className="rounded-full">
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Comment
          </Button>
        </div>
      </form>

      {comments.length ? (
        <ul className={embedded ? "mt-3 space-y-2" : "mt-4 space-y-2"}>
          {comments.map((c) => (
            <li key={c.id} className="rounded-xl bg-muted/40 px-3 py-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 font-medium"><span aria-hidden>{c.actor.emoji}</span>{c.actor.href ? <Link href={c.actor.href} className="hover:underline">{c.actor.name}</Link> : c.actor.name}</span>
                  <span className="text-muted-foreground"> · {timeAgo(c.createdAt)}</span>
                </span>
                <FlagButton targetType="COMMENT" targetId={c.id} />
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed text-foreground/90">{c.body}</p>
              <ActivitySocialActions countrySlug={countrySlug} targetType="COMMENT" targetId={c.id} href={`/${countrySlug}/activity?item=COMMENT:${encodeURIComponent(c.id)}`} initial={c.summary} actors={actors} />
            </li>
          ))}
        </ul>
      ) : (
        <p className={embedded ? "rounded-xl border border-dashed py-6 text-center text-sm text-muted-foreground" : "mt-4 rounded-xl border border-dashed py-6 text-center text-sm text-muted-foreground"}>
          No comments yet — start the conversation.
        </p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Flag (report content) button — small inline trigger used on comments,
// products, price reports and shops.
// ---------------------------------------------------------------------------
const REASONS = [
  { value: "wrong_price", label: "Wrong price" },
  { value: "outdated", label: "Outdated info" },
  { value: "spam", label: "Spam" },
  { value: "offensive", label: "Offensive" },
  { value: "other", label: "Something else" },
];

export function FlagButton({
  targetType,
  targetId,
  label,
}: {
  targetType: "PRODUCT" | "PRICE_REPORT" | "COMMENT" | "SHOP";
  targetId: string;
  label?: string;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("wrong_price");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/content-reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetType, targetId, reason, note: note.trim() || null }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setDone(true);
      toast({ title: "Report sent", description: "Our moderators will take a look — thank you." });
    } catch (err) {
      toast({ title: "Could not send", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return <span className="text-[11px] font-medium text-muted-foreground">reported ✓</span>;
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
      <button
        type="button"
        className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
        aria-expanded={open}
        aria-label={label ?? "Report this content"}
      >
        <Flag className="size-3" /> {label ?? "Report"}
      </button>
      </PopoverTrigger>
        <PopoverContent align="end" className="w-60 max-w-[calc(100vw-2rem)] rounded-xl p-3">
          <form onSubmit={submit} className="space-y-2">
            <p className="text-xs font-bold">Why are you reporting this?</p>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-8 w-full rounded-lg border bg-card px-2 text-xs"
              aria-label="Report reason"
            >
              {REASONS.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
            <Textarea
              rows={2}
              placeholder="Optional detail…"
              aria-label="Report details (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="text-xs"
              maxLength={300}
            />
            <div className="flex justify-end gap-1.5">
              <Button type="button" size="sm" variant="ghost" className="h-7 rounded-full text-xs" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busy} className="h-7 rounded-full text-xs">
                {busy ? <Loader2 className="size-3 animate-spin" /> : <Flag className="size-3" />} Send report
              </Button>
            </div>
          </form>
        </PopoverContent>
    </Popover>
  );
}
