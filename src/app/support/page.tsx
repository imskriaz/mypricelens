import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Bot, LifeBuoy, Bell, Headset } from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { SiteFrame } from "@/components/site/site-frame";
import { getSiteConfig } from "@/lib/config";
import { NewTicketForm, MyTickets } from "@/components/site/support-view";
import { FeedbackContent } from "@/components/site/feedback-content";

export const metadata: Metadata = {
  title: "Support & tickets",
  description:
    "Ask the AI assistant for instant price answers, or open a human support ticket — price disputes, bugs, account trouble and partnerships. Passwordless, no account required to start.",
};

type SupportUser = Awaited<ReturnType<typeof getCurrentUser>>;

export async function SupportContent({ user, page = "account support" }: { user: SupportUser; page?: string }) {
  const config = await getSiteConfig();
  const enabled = config["support.ticketsEnabled"] !== false;

  const tickets = user
    ? await db.supportTicket.findMany({
        where: { userId: user.id },
        orderBy: { updatedAt: "desc" },
        take: 25,
        include: { messages: { select: { sender: true } } },
      })
    : [];

  return (
    <div className="w-full min-w-0 space-y-5">
      <div className="mb-6">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Support &amp; tickets</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Two kinds of help: the <span className="font-semibold text-foreground">AI assistant</span> answers price
          questions instantly (the chat bubble on every page), and <span className="font-semibold text-foreground">human tickets</span> handle
          the rest — wrong prices, bugs, accounts, partnerships.
        </p>
      </div>

      <div className="mb-6 grid gap-2.5 sm:grid-cols-3">
        {[
          { icon: <Bot className="size-4 text-violet-600" />, title: "AI — instant", text: "Where is X cheapest? Is Y rising? Ask the bubble, bottom-right on any page.", href: null },
          { icon: <Headset className="size-4 text-primary" />, title: "Humans — tickets", text: "Wrong price, bug or account trouble? Open a tracked ticket below.", href: null },
          { icon: <Bell className="size-4 text-amber-600" />, title: "Replies notify you", text: "When the team answers, the bell (notifications) lights up with the thread link.", href: null },
        ].map((x) => (
          <div key={x.title} className="rounded-xl border p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold">{x.icon} {x.title}</div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{x.text}</p>
          </div>
        ))}
      </div>

      {enabled ? (
        <NewTicketForm signedIn={!!user} page={page} />
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-10 text-center">
          <LifeBuoy className="size-8 text-muted-foreground" />
          <p className="text-sm font-medium">Tickets are currently closed</p>
          <p className="text-xs text-muted-foreground">The site admin can re-open them from /admin/config.</p>
        </div>
      )}

      {/* my tickets */}
      <section className="mt-8">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
            <LifeBuoy className="size-4 text-primary" /> My tickets
            {tickets.length ? (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{tickets.length}</span>
            ) : null}
          </h2>
          {user ? null : (
            <p className="text-[11px] text-muted-foreground">
              Filed a ticket as a guest? It was linked to the account we created —{" "}
              <Link href="/login" className="font-semibold text-primary hover:underline">sign in</Link> to see it.
            </p>
          )}
        </div>
        <MyTickets
          tickets={tickets.map((t) => ({
            id: t.id,
            subject: t.subject,
            category: t.category,
            priority: t.priority,
            status: t.status,
            source: t.source,
            createdAt: t.createdAt.toISOString(),
            updatedAt: t.updatedAt.toISOString(),
            replies: t.messages.filter((m) => m.sender !== "USER").length,
          }))}
          emptyHint={user ? "When you open one, it appears here with its full reply thread." : "Sign in to see your past tickets, or open one now — it takes a minute."}
        />
      </section>

      <section className="mt-10 border-t pt-8" aria-labelledby="feedback-heading">
        <h2 id="feedback-heading" className="mb-4 text-base font-bold">Feedback &amp; ideas</h2>
        <FeedbackContent user={user} page={page} />
      </section>
    </div>
  );
}

export default async function SupportPage() {
  const [user, hdrs] = await Promise.all([getCurrentUser(), headers()]);
  if (!user) {
    const page = (hdrs.get("referer") ?? "support page").slice(0, 120);
    return <SiteFrame><div>{<SupportContent user={null} page={page} />}</div></SiteFrame>;
  }
  return <SiteFrame><div><SupportContent user={user} /></div></SiteFrame>;
}
