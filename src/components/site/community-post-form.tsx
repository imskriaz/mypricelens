"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, Send, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuthModal } from "@/components/site/auth-store";
import { useToast } from "@/hooks/use-toast";
import type { ActivityActor } from "@/lib/activity-social";
import { useSelectedActivityActor } from "@/components/site/social-identity-store";
import { SocialIdentityPicker } from "@/components/site/social-identity-picker";

export function CommunityPostForm({ country, signedIn, actors, onDone, kind = "POST" }: { country: string; signedIn: boolean; actors: ActivityActor[]; onDone: () => void; kind?: "POST" | "ARTICLE" }) {
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const { openAuth } = useAuthModal();
  const { toast } = useToast();
  const actor = useSelectedActivityActor(country, actors);
  const foreignActor = actor?.countrySlug && actor.countrySlug !== country ? actor : null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!signedIn) {
      onDone();
      openAuth({ mode: "login", intent: "to share a market update" });
      return;
    }
    if (foreignActor) return;
    setBusy(true);
    try {
      const response = await fetch("/api/community/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ country, body, title, imageUrl, kind, actorType: actor?.type, actorId: actor?.id }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not post update");
      toast({ title: kind === "ARTICLE" ? "Article published" : "Update posted", description: "It is now in the country Activity." });
      setBody("");
      setTitle("");
      setImageUrl("");
      onDone();
    } catch (error) {
      toast({ title: "Could not post update", description: (error as Error).message, variant: "destructive" });
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <SocialIdentityPicker countrySlug={country} actors={actors} label="Posting as" className="border bg-muted/35" />
      {foreignActor ? (
        <p role="status" className="rounded-xl bg-muted/55 p-3 text-xs text-muted-foreground">
          {foreignActor.name} can post updates in its home country. Choose your personal profile or a local shop/provider to post here, or <Link href={`/${foreignActor.countrySlug}/activity`} className="font-semibold text-primary underline">open its home-country Pulse</Link>. You can still comment and react here as {foreignActor.name}.
        </p>
      ) : null}
      {kind === "ARTICLE" ? <>
        <div className="space-y-1.5"><Label htmlFor="article-title">Title</Label><Input id="article-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={140} placeholder="A useful market story or insight" autoFocus /></div>
        <div className="space-y-1.5"><Label htmlFor="article-image">Image URL <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="article-image" type="url" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://example.com/market-photo.jpg" /></div>
      </> : null}
      <Textarea
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={kind === "ARTICLE" ? 8000 : 800}
        rows={kind === "ARTICLE" ? 10 : 7}
        autoFocus={kind !== "ARTICLE"}
        placeholder={kind === "ARTICLE" ? "Write the article body, context, and what readers should know…" : "What changed in your market today? Share a price observation, local find, or useful context…"}
        className="min-h-40 resize-y rounded-2xl border-0 bg-muted/55 p-4 text-sm shadow-inner focus-visible:ring-2"
        aria-label="Market update"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <ShieldCheck className="size-3.5 text-primary" /> Public in this country&apos;s Activity · {body.length}/{kind === "ARTICLE" ? 8000 : 800}
        </p>
        <Button type="submit" disabled={busy || Boolean(foreignActor) || (signedIn && (body.trim().length < 2 || (kind === "ARTICLE" && title.trim().length < 3)))} className="rounded-full px-5">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          {signedIn ? kind === "ARTICLE" ? "Publish article" : "Post update" : "Sign in to post"}
        </Button>
      </div>
    </form>
  );
}
