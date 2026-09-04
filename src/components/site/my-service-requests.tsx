"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, MessageSquareText, Send, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type RequestRow = {
  id: string;
  status: string;
  message: string;
  quantity: string | null;
  createdAt: string;
  service: { id: string; title: string; emoji: string; unit: string; rate: number | null; providerName: string };
  messages: { id: string; authorId: string; body: string; createdAt: string }[];
};

const statusStyle: Record<string, string> = {
  NEW: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200",
  REPLIED: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200",
  ACCEPTED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200",
  CLOSED: "bg-muted text-muted-foreground",
};

export function MyServiceRequests({ userId }: { userId: string }) {
  const { toast } = useToast();
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/services?scope=requester", { cache: "no-store" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not load service requests");
      setRequests(json.requests ?? []);
    } catch (error) {
      toast({ title: "Could not load service requests", description: (error as Error).message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  const reply = async (requestId: string) => {
    const body = (drafts[requestId] ?? "").trim();
    if (body.length < 2) return;
    setBusy(requestId);
    try {
      const response = await fetch("/api/services", {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "request-reply", requestId, body }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not send reply");
      setDrafts((current) => ({ ...current, [requestId]: "" }));
      await load();
      toast({ title: "Message sent" });
    } catch (error) {
      toast({ title: "Could not send message", description: (error as Error).message, variant: "destructive" });
    } finally { setBusy(null); }
  };

  if (loading) return <div className="mb-8 flex h-20 items-center justify-center rounded-xl border"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div>;
  if (!requests.length) return null;

  return (
    <section className="mb-8" aria-labelledby="my-service-requests-heading">
      <div className="mb-2.5">
        <h2 id="my-service-requests-heading" className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
          <Wrench className="size-4 text-primary" /> My service requests
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">Continue conversations with providers you contacted.</p>
      </div>
      <div className="space-y-2">
        {requests.map((request) => (
          <article key={request.id} className="rounded-xl border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-semibold"><span aria-hidden>{request.service.emoji}</span> {request.service.title} <span className="font-normal text-muted-foreground">· {request.service.providerName}</span></p>
              <span className={cn("rounded-full px-2 py-0.5 text-[9px] font-bold uppercase", statusStyle[request.status])}>{request.status}</span>
            </div>
            <div className="mt-2 space-y-1.5 border-l-2 border-muted pl-3 text-xs leading-relaxed">
              <p><span className="font-semibold">You:</span> {request.message}</p>
              {request.messages.map((message) => (
                <p key={message.id}><span className="font-semibold">{message.authorId === userId ? "You" : request.service.providerName}:</span> {message.body}</p>
              ))}
            </div>
            {request.status !== "CLOSED" ? (
              <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); void reply(request.id); }}>
                <Input aria-label={`Reply to ${request.service.title}`} value={drafts[request.id] ?? ""} onChange={(event) => setDrafts((current) => ({ ...current, [request.id]: event.target.value }))} placeholder="Reply to the provider…" minLength={2} maxLength={2000} />
                <Button type="submit" size="sm" className="shrink-0 rounded-full" disabled={busy === request.id || (drafts[request.id] ?? "").trim().length < 2}>
                  {busy === request.id ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}<span className="sr-only">Send reply</span>
                </Button>
              </form>
            ) : <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground"><MessageSquareText className="size-3" /> This conversation is closed.</p>}
          </article>
        ))}
      </div>
    </section>
  );
}
