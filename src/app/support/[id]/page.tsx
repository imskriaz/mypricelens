import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, LifeBuoy, Bot, Headset, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { TicketReplyBox } from "@/components/site/ticket-thread";
import { TicketStatusBadge } from "@/components/site/support-view";
import { fmtDateFull, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SiteFrame } from "@/components/site/site-frame";

type Params = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "Ticket", robots: { index: false, follow: false } };

export default async function TicketDetailPage({ params }: Params) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=/support/${id}`);

  const ticket = await db.supportTicket.findUnique({
    where: { id },
    include: { messages: { orderBy: { createdAt: "asc" } } },
  });
  if (!ticket) notFound();

  const isStaff = user.role === "ADMIN";
  if (ticket.userId !== user.id && !isStaff) notFound();

  return (
    <SiteFrame><div className="w-full min-w-0 space-y-5">
      {/* breadcrumbs */}
      <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <Link href="/" className="shrink-0 whitespace-nowrap hover:text-foreground">MyPriceLens</Link>
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap"><ChevronRight className="size-3" /><Link href="/support" className="hover:text-foreground">Support</Link></span>
        <span className="inline-flex min-w-0 max-w-full items-center gap-1"><ChevronRight className="size-3 shrink-0" /><span className="truncate whitespace-nowrap text-foreground">#{ticket.id.slice(-8).toUpperCase()}</span></span>
      </nav>

      {/* header */}
      <div className="mb-5 rounded-2xl border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-lg font-bold tracking-tight">
              {ticket.subject}
              <TicketStatusBadge status={ticket.status} />
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              #{ticket.id.slice(-8).toUpperCase()} · {ticket.category.toLowerCase()} · {ticket.priority.toLowerCase()} priority ·
              opened {fmtDateFull(ticket.createdAt.toISOString())} · {ticket.name} ({ticket.email})
              {ticket.source === "CHATBOT" ? " · from support chat" : ""}
            </p>
          </div>
        </div>
        {ticket.page ? (
          <p className="mt-2 truncate text-[11px] text-muted-foreground">from page: {ticket.page}</p>
        ) : null}
      </div>

      {/* thread */}
      <ol className="space-y-3">
        {ticket.messages.map((m) => (
          <li
            key={m.id}
            className={cn(
              "rounded-2xl border p-3.5",
              m.sender === "USER" ? "bg-card" : m.sender === "STAFF" ? "border-primary/40 bg-primary/5" : "bg-violet-50 dark:bg-violet-950/20"
            )}
          >
            <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold">
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-full",
                  m.sender === "STAFF" ? "bg-primary text-primary-foreground" : m.sender === "BOT" ? "bg-violet-500 text-white" : "bg-muted text-foreground"
                )}
              >
                {m.sender === "STAFF" ? <Headset className="size-3" /> : m.sender === "BOT" ? <Bot className="size-3" /> : <UserRound className="size-3" />}
              </span>
              {m.senderName}
              <span className="font-normal text-muted-foreground">
                {m.sender === "STAFF" ? "· support team" : m.sender === "BOT" ? "· assistant" : "· you"} · {timeAgo(m.createdAt.toISOString())}
              </span>
            </div>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{m.body}</p>
          </li>
        ))}
      </ol>

      {/* reply / staff controls */}
      {ticket.status !== "CLOSED" ? (
        <TicketReplyBox ticketId={ticket.id} isStaff={isStaff} status={ticket.status} priority={ticket.priority} />
      ) : (
        <div className="mt-5 flex flex-col items-center gap-2 rounded-2xl border border-dashed p-6 text-center">
          <LifeBuoy className="size-7 text-muted-foreground" />
          <p className="text-sm font-medium">This ticket is closed</p>
          <p className="text-xs text-muted-foreground">
            {isStaff ? "Reopen the ticket in support management if more help is needed." : "Still need help? Open a new ticket from the support page."}
          </p>
        </div>
      )}
    </div></SiteFrame>
  );
}
