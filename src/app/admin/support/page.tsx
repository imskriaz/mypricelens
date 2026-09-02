import type { Metadata } from "next";
import { db } from "@/lib/db";
import { listEmails } from "@/lib/email";
import { SupportConsole } from "@/components/admin/support-console";

export const metadata: Metadata = { title: "Support tickets" };

export default async function AdminSupportPage() {
  const [tickets, emails] = await Promise.all([
    db.supportTicket.findMany({
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: { messages: { orderBy: { createdAt: "asc" } } },
    }),
    listEmails(60),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold tracking-tight">Support tickets</h1>
        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
          Human support queue — replies notify the requester instantly (bell + email). AI chat hand-offs are tagged <span className="font-semibold text-violet-600 dark:text-violet-400">from chat</span>.
        </p>
      </div>
      <SupportConsole
        emails={emails}
        tickets={tickets.map((t) => ({
          id: t.id,
          name: t.name,
          email: t.email,
          subject: t.subject,
          category: t.category,
          priority: t.priority,
          status: t.status,
          source: t.source,
          page: t.page,
          createdAt: t.createdAt.toISOString(),
          updatedAt: t.updatedAt.toISOString(),
          messages: t.messages.map((m) => ({
            id: m.id,
            sender: m.sender,
            senderName: m.senderName,
            body: m.body,
            emailed: m.emailed,
            createdAt: m.createdAt.toISOString(),
          })),
        }))}
      />
    </div>
  );
}
