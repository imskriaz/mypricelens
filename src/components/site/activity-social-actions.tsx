"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Archive, BadgeCheck, Lightbulb, Loader2, MessageCircle, Send, Share2, ThumbsUp } from "lucide-react";
import type { ActivityActor, ActivityReactionKind, ActivitySocialSummary, ActivityTargetType } from "@/lib/activity-social";
import { useAuthModal } from "@/components/site/auth-store";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useSelectedActivityActor } from "@/components/site/social-identity-store";
import { SocialIdentityPicker } from "@/components/site/social-identity-picker";

type FeedComment = { id: string; body: string; createdAt: string; actor: ActivityActor; summary: ActivitySocialSummary };
const reactionMeta: Record<ActivityReactionKind, { label: string; icon: typeof ThumbsUp }> = {
  LIKE: { label: "Like", icon: ThumbsUp },
  HELPFUL: { label: "Helpful", icon: BadgeCheck },
  INSIGHTFUL: { label: "Insightful", icon: Lightbulb },
};

export function ActivitySocialActions({ countrySlug, targetType, targetId, href, proofHref, initial, actors, depth = 0 }: {
  countrySlug: string;
  targetType: ActivityTargetType;
  targetId: string;
  href: string;
  proofHref?: string | null;
  initial: ActivitySocialSummary;
  actors: ActivityActor[];
  depth?: number;
}) {
  const request = (input: RequestInfo | URL, init?: RequestInit) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12_000);
    return fetch(input, { ...init, signal: controller.signal }).finally(() => window.clearTimeout(timer));
  };
  const [summary, setSummary] = useState(initial);
  const [comments, setComments] = useState<FeedComment[] | null>(null);
  const [commentState, setCommentState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const { openAuth } = useAuthModal();
  const { toast } = useToast();
  const commentsId = useId();
  const actor = useSelectedActivityActor(countrySlug, actors);
  const isReply = targetType === "ACTIVITY_COMMENT" || targetType === "COMMENT";
  // Keep nested threads within the server's eight-level reply limit.
  const canReply = depth < 8;
  const endpoint = `/api/activity/social?country=${encodeURIComponent(countrySlug)}&targetType=${targetType}&targetId=${encodeURIComponent(targetId)}`;

  const loadComments = async () => {
    setCommentState("loading");
    try {
      const response = await request(endpoint);
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not load comments");
      setComments(json.comments ?? []);
      setSummary(json.summary ?? summary);
      setCommentState("ready");
    } catch {
      setCommentState("error");
    }
  };

  const toggleComments = () => {
    const next = !open;
    setOpen(next);
    if (next && comments === null) void loadComments();
  };

  const react = async (kind: ActivityReactionKind) => {
    setBusy(true);
    try {
      const response = await request("/api/activity/social", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "reaction", country: countrySlug, targetType, targetId, kind, actorType: actor?.type, actorId: actor?.id }) });
      const json = await response.json();
      if (response.status === 401) return openAuth({ mode: "login", intent: "to react to this update" });
      if (!response.ok) throw new Error(json.error ?? "Could not react");
      setSummary(json.summary);
    } catch (error) {
      toast({ title: "Could not react", description: (error as Error).message, variant: "destructive" });
    } finally { setBusy(false); }
  };

  const comment = async () => {
    if (busy || !canReply || body.trim().length < 2) return;
    setBusy(true);
    try {
      const response = await request("/api/activity/social", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "comment", country: countrySlug, targetType, targetId, body, actorType: actor?.type, actorId: actor?.id }) });
      const json = await response.json();
      if (response.status === 401) return openAuth({ mode: "login", intent: "to comment on this update" });
      if (!response.ok) throw new Error(json.error ?? "Could not comment");
      setComments((current) => [...(current ?? []), json.comment]);
      setSummary(json.summary);
      setBody("");
    } catch (error) {
      toast({ title: "Could not comment", description: (error as Error).message, variant: "destructive" });
    } finally { setBusy(false); }
  };

  const share = async () => {
    const url = new URL(href, window.location.origin).toString();
    try {
      if (navigator.share) await navigator.share({ title: "MyPriceLens activity", url });
      else { await navigator.clipboard.writeText(url); toast({ title: "Link copied" }); }
    } catch (error) {
      if ((error as DOMException).name !== "AbortError") toast({ title: "Could not share", variant: "destructive" });
    }
  };

  return (
    <div className="mt-2 border-t pt-1.5">
      <div className="flex flex-wrap items-center gap-0.5" aria-label="Social actions">
        {actors.length ? <SocialIdentityPicker countrySlug={countrySlug} actors={actors} compact label="Reacting as" className="mr-1 px-1" /> : null}
        {(Object.keys(reactionMeta) as ActivityReactionKind[]).map((kind) => {
          const { label, icon: Icon } = reactionMeta[kind];
          const active = summary.viewerReactions.includes(kind);
          return (
            <button key={kind} type="button" disabled={busy} aria-label={`${label}${summary.reactions[kind] ? `, ${summary.reactions[kind]}` : ""}`} title={label} aria-pressed={active} onClick={() => react(kind)} className={cn("flex min-h-11 items-center gap-1 rounded-full px-2 text-[10px] font-semibold hover:bg-accent", active ? "bg-primary/10 text-primary" : "text-muted-foreground")}>
              <Icon className="size-3.5" /> <span className="hidden sm:inline">{label}</span>{summary.reactions[kind] ? <span className="tabular-nums">{summary.reactions[kind]}</span> : null}
            </button>
          );
        })}
        {canReply ? <button type="button" onClick={toggleComments} aria-expanded={open} aria-controls={commentsId} className="flex min-h-11 items-center gap-1 rounded-full px-2 text-[10px] font-semibold text-muted-foreground hover:bg-accent hover:text-foreground">
          <MessageCircle className="size-3.5" /> {isReply ? "Reply" : "Comment"} {summary.comments ? <span className="tabular-nums">{summary.comments}</span> : null}
        </button> : null}
        {depth === 0 ? proofHref ? <a href={proofHref} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-1 rounded-full px-2 text-[10px] font-semibold text-muted-foreground hover:bg-accent hover:text-foreground">
          <Archive className="size-3.5" /> Proof
        </a> : <span title="No archive snapshot or screenshot proof has been attached" className="flex min-h-11 cursor-not-allowed items-center gap-1 rounded-full px-2 text-[10px] font-semibold text-muted-foreground/50">
          <Archive className="size-3.5" /> Proof
        </span> : null}
        {depth === 0 ? <button type="button" onClick={share} className="ml-auto flex min-h-11 items-center gap-1 rounded-full px-2 text-[10px] font-semibold text-muted-foreground hover:bg-accent hover:text-foreground">
          <Share2 className="size-3.5" /> Share
        </button> : null}
      </div>
      {open ? (
        <div id={commentsId} className="space-y-2 px-1 pb-1 pt-2">
          {commentState === "loading" ? <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" aria-label="Loading comments" /> : null}
          {commentState === "error" ? (
            <div className="rounded-xl border border-dashed p-3 text-center text-[11px] text-muted-foreground">
              Comments could not load. <button type="button" onClick={() => void loadComments()} className="font-semibold text-primary hover:underline">Retry</button>
            </div>
          ) : null}
          {commentState === "ready" && comments?.length === 0 ? <p className="py-1 text-center text-[11px] text-muted-foreground">No comments yet. Start the conversation.</p> : null}
          {comments?.map((item) => (
            <div key={item.id} data-activity-comment={item.id} className="min-w-0 rounded-xl bg-muted/50 px-2 py-2 text-[11px]">
              <p className="flex items-center gap-2 font-semibold"><span aria-hidden>{item.actor.emoji}</span>{item.actor.href ? <Link href={item.actor.href} className="min-w-0 break-words hover:underline">{item.actor.name}</Link> : item.actor.name}</p>
              <p className="whitespace-pre-wrap break-words text-muted-foreground">{item.body}</p>
              <ActivitySocialActions countrySlug={countrySlug} targetType="ACTIVITY_COMMENT" targetId={item.id} href={href} initial={item.summary} actors={actors} depth={depth + 1} />
            </div>
          ))}
          {actors.length ? <SocialIdentityPicker countrySlug={countrySlug} actors={actors} /> : null}
          <div className="flex items-center gap-2">
            <input value={body} onChange={(event) => setBody(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void comment(); } }} maxLength={600} placeholder={isReply ? "Write a reply…" : "Write a comment…"} aria-label={isReply ? "Write a reply" : "Write a comment"} className="h-9 min-w-0 flex-1 rounded-full border bg-background px-3 text-xs outline-none focus:ring-2 focus:ring-ring" />
            <button type="button" onClick={comment} disabled={busy || body.trim().length < 2} aria-label={isReply ? "Post reply" : "Post comment"} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"><Send className="size-3.5" /></button>
          </div>
        </div>
      ) : null}
      {!canReply ? <p className="px-1 text-[10px] text-muted-foreground">Reply to an earlier comment to continue this conversation.</p> : null}
    </div>
  );
}
