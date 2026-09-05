"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send, Headset } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";

// Reply box for a ticket thread. Users send replies; admins get the same box
// plus status/priority controls (their reply notifies the requester).
export function TicketReplyBox({
  ticketId,
  isStaff,
  status,
  priority,
}: {
  ticketId: string;
  isStaff: boolean;
  status: string;
  priority: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [reply, setReply] = useState("");
  const [nextStatus, setNextStatus] = useState(status);
  const [nextPriority, setNextPriority] = useState(priority);
  const [busy, setBusy] = useState(false);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`/api/tickets/${ticketId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reply: reply.trim() || undefined,
          ...(isStaff ? { status: nextStatus, priority: nextPriority } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed");
      const deliveryNote = json.emailStatus === "SENT"
        ? "The requester email was delivered."
        : json.emailStatus === "QUEUED"
          ? "The requester email is queued for delivery."
          : json.emailStatus === "FAILED"
            ? "The reply is saved, but email delivery failed."
            : `Ticket is now ${json.status.toLowerCase()}.`;
      toast({
        title: isStaff ? "Reply saved" : "Reply sent — the team was notified",
        description: isStaff ? deliveryNote : undefined,
        variant: json.emailStatus === "FAILED" ? "destructive" : undefined,
      });
      setReply("");
      router.refresh();
    } catch (err) {
      toast({ title: "Could not send", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={send} className="mt-5 space-y-3 rounded-2xl border bg-card p-4 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
        <Headset className="size-4 text-primary" /> {isStaff ? "Staff reply" : "Reply to support"}
      </h2>
      <Textarea
        rows={3}
        placeholder={isStaff ? "Write the answer the requester will see…" : "Add details or reply to the team…"}
        value={reply}
        onChange={(e) => setReply(e.target.value)}
        maxLength={4000}
        aria-label="Reply"
      />
      {isStaff ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="tb-status">Set status</Label>
            <Select value={nextStatus} onValueChange={setNextStatus}>
              <SelectTrigger id="tb-status" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="OPEN">Open</SelectItem>
                <SelectItem value="STAFF_REPLY">Staff replied</SelectItem>
                <SelectItem value="USER_REPLY">User replied</SelectItem>
                <SelectItem value="RESOLVED">Resolved</SelectItem>
                <SelectItem value="CLOSED">Closed</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="tb-priority">Priority</Label>
            <Select value={nextPriority} onValueChange={setNextPriority}>
              <SelectTrigger id="tb-priority" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="LOW">Low</SelectItem>
                <SelectItem value="NORMAL">Normal</SelectItem>
                <SelectItem value="HIGH">High</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={busy || !reply.trim()} className="rounded-full">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send reply
        </Button>
      </div>
    </form>
  );
}
