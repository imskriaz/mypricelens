"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const KINDS = [
  { value: "IDEA", label: "💡 Idea", hint: "Suggest a feature or a shop to track" },
  { value: "BUG", label: "🐞 Bug", hint: "Something looks wrong or broken" },
  { value: "PRAISE", label: "💚 Praise", hint: "Tell us what's working well" },
  { value: "OTHER", label: "💬 Other", hint: "Anything else" },
];

export function FeedbackForm({ page, signedIn, userEmail }: { page: string; signedIn: boolean; userEmail: string | null }) {
  const { toast } = useToast();
  const [kind, setKind] = useState("IDEA");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 5) {
      toast({ title: "Tell us a bit more", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, message: message.trim(), email: signedIn ? userEmail : email || null, page }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      setDone(true);
      toast({ title: "Feedback sent — thank you!", description: "We read every message." });
    } catch (err) {
      toast({ title: "Could not send", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl border p-8 text-center">
        <CheckCircle2 className="size-10 text-emerald-600" />
        <p className="text-base font-bold">Feedback received</p>
        <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
          Thanks for helping MyPriceLens get better. Every message lands in the admin console and is read by a human.
        </p>
        <Button variant="outline" className="mt-2 rounded-full" onClick={() => { setDone(false); setMessage(""); setEmail(""); }}>
          Send another
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border p-4 sm:p-5">
      <div>
        <span id="feedback-kind-label" className="text-sm font-medium">What kind of feedback?</span>
        <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-labelledby="feedback-kind-label">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              onClick={() => setKind(k.value)}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-left transition-colors",
                kind === k.value ? "border-primary bg-primary/10" : "bg-card hover:bg-accent"
              )}
              aria-pressed={kind === k.value}
            >
              <span className="block text-sm font-semibold">{k.label}</span>
              <span className="block text-[11px] leading-tight text-muted-foreground">{k.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor="fb-msg">Your message *</Label>
        <Textarea
          id="fb-msg"
          rows={5}
          placeholder="e.g. It would be great if… / The price chart on product X shows…"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={2000}
          required
        />
        <p className="text-[11px] text-muted-foreground">{message.length}/2000</p>
      </div>

      {!signedIn ? (
        <div className="space-y-1">
          <Label htmlFor="fb-email">Your email <span className="text-muted-foreground">(optional — only if you&apos;d like a reply)</span></Label>
          <Input id="fb-email" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-muted-foreground">Sent from: {page || "feedback page"}</p>
        <Button type="submit" disabled={busy} className="rounded-full">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send feedback
        </Button>
      </div>
    </form>
  );
}
