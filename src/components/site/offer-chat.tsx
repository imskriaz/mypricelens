"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, MessageCircle, RefreshCw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAuthModal } from "./auth-store";

type ChatMessage = { id: string; authorId: string; authorName: string; body: string; readAt: string | null; createdAt: string };
type Conversation = { id: string; offerId: string; buyer: { id: string; name: string }; messages: ChatMessage[] };

export function OfferChat({
  offerId,
  producerId,
  producerName,
  offerStatus,
  signedIn,
  viewerId,
}: {
  offerId: string;
  producerId: string;
  producerName: string;
  offerStatus: string;
  signedIn: boolean;
  viewerId: string | null;
}) {
  const { toast } = useToast();
  const { openAuth } = useAuthModal();
  const [open, setOpen] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const isProducer = viewerId === producerId;
  const canSend = offerStatus !== "CLOSED";
  const selected = useMemo(() => conversations.find((conversation) => conversation.id === selectedId) ?? conversations[0] ?? null, [conversations, selectedId]);

  const load = useCallback(async () => {
    if (!signedIn) return;
    setLoading(true);
    try {
      const query = new URLSearchParams({ offerId });
      if (selectedId) query.set("conversationId", selectedId);
      const response = await fetch(`/api/exchange/chat?${query.toString()}`, { cache: "no-store" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not load chat");
      const next = (json.conversations ?? []) as Conversation[];
      setConversations(next);
      if (selectedId && !next.some((conversation) => conversation.id === selectedId)) setSelectedId(next[0]?.id ?? null);
      if (!selectedId && next[0]) setSelectedId(next[0].id);
    } catch (error) {
      toast({ title: "Could not load offer chat", description: (error as Error).message, variant: "destructive" });
    } finally { setLoading(false); }
  }, [offerId, selectedId, signedIn, toast]);

  useEffect(() => {
    if (!open || !signedIn) return;
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(timer);
  }, [load, open, signedIn]);

  const send = async () => {
    const message = draft.trim();
    if (message.length < 2) return;
    setSending(true);
    try {
      const response = await fetch("/api/exchange/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ offerId, conversationId: selected?.id, message }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not send message");
      setDraft("");
      if (json.conversationId) setSelectedId(json.conversationId);
      await load();
    } catch (error) {
      toast({ title: "Could not send message", description: (error as Error).message, variant: "destructive" });
    } finally { setSending(false); }
  };

  const openChat = () => {
    if (!signedIn) {
      openAuth({ mode: "login", intent: "to chat with the offer producer" });
      return;
    }
    setOpen(true);
  };

  return (
    <>
      <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={openChat}>
        <MessageCircle className="size-3.5" /> Chat
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><MessageCircle className="size-4 text-primary" /> Offer chat</DialogTitle>
            <DialogDescription>{isProducer ? "Reply privately to buyers who contacted this offer." : `Message ${producerName} privately about this offer.`}</DialogDescription>
          </DialogHeader>

          {isProducer && conversations.length > 1 ? (
            <div className="flex gap-1.5 overflow-x-auto border-b pb-2" aria-label="Buyer conversations">
              {conversations.map((conversation) => (
                <Button key={conversation.id} type="button" size="sm" variant={selected?.id === conversation.id ? "secondary" : "outline"} className="shrink-0 rounded-full text-xs" onClick={() => setSelectedId(conversation.id)}>
                  {conversation.buyer.name}
                </Button>
              ))}
            </div>
          ) : null}

          <div className="min-h-40 rounded-xl border bg-muted/20 p-3" aria-live="polite">
            {loading && !selected ? <div className="flex h-32 items-center justify-center"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div> : selected?.messages.length ? (
              <div className="space-y-2">
                {selected.messages.map((message) => {
                  const mine = message.authorId === viewerId;
                  return <div key={message.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}><div className={`max-w-[84%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${mine ? "bg-primary text-primary-foreground" : "border bg-card"}`}><p className="mb-0.5 text-[10px] font-semibold opacity-75">{mine ? "You" : message.authorName}</p><p className="whitespace-pre-wrap">{message.body}</p></div></div>;
                })}
              </div>
            ) : (
              <p className="flex h-32 items-center justify-center text-center text-xs text-muted-foreground">Start a private conversation about pickup, timing, quality, or delivery.</p>
            )}
          </div>
          {canSend ? <div className="flex items-end gap-2">
              <Textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={2000} placeholder={isProducer ? "Reply to this buyer…" : "Ask the producer a question…"} aria-label="Chat message" />
              <Button type="button" size="icon" className="shrink-0 rounded-full" disabled={sending || draft.trim().length < 2} onClick={() => void send()} aria-label="Send message">
                {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              </Button>
            </div> : <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">This offer is closed, so new messages are disabled.</p>}
          <Button type="button" variant="ghost" size="sm" className="mx-auto h-7 rounded-full text-xs" disabled={loading} onClick={() => void load()}><RefreshCw className="size-3" /> Refresh</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
