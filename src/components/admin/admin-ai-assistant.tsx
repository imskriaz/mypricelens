"use client";

import { useState } from "react";
import { Bot, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export function AdminAiAssistant() {
  const [open, setOpen] = useState(false); const [prompt, setPrompt] = useState(""); const [answer, setAnswer] = useState(""); const [busy, setBusy] = useState(false);
  const ask = async () => { if (!prompt.trim()) return; setBusy(true); try { const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ country: "bd", page: { path: "/admin", title: "Administration" }, messages: [{ role: "user", content: `You are helping an administrator. Give concise, evidence-based operational guidance. Do not invent database facts. ${prompt.trim()}` }] }) }); const json = await res.json(); setAnswer(res.ok ? String(json.message ?? json.reply ?? "No answer returned.") : String(json.error ?? "AI assistant unavailable")); } catch (error) { setAnswer(error instanceof Error ? error.message : "AI assistant unavailable"); } finally { setBusy(false); } };
  return <><Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => setOpen(true)}><Bot className="size-3.5" /> Admin AI</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent className="sm:max-w-xl"><DialogHeader><DialogTitle>Admin AI assistant</DialogTitle><DialogDescription>Ask about catalog operations, moderation, sync health, or configuration. Answers are grounded in the current assistant context and never replace review.</DialogDescription></DialogHeader><div className="space-y-3"><Textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Example: explain which provider records need review first" rows={4} /><div className="flex justify-end"><Button onClick={() => void ask()} disabled={busy || !prompt.trim()}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Ask</Button></div>{answer ? <div className="whitespace-pre-wrap rounded-lg border bg-muted/30 p-3 text-sm">{answer}</div> : null}</div></DialogContent></Dialog></>;
}
