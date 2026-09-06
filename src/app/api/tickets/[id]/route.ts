import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";
import { sendEmail } from "@/lib/email";

// /api/tickets/[id] — thread + replies.
// GET  : ticket with messages (owner or admin only)
// POST : reply to the thread. Admin replies mark STAFF_REPLY and notify the
//        requester (bell + email outbox when ticket emails are on); user
//        replies mark USER_REPLY. Admin can also change status/priority in
//        the same call.

const STATUSES = ["OPEN", "STAFF_REPLY", "USER_REPLY", "RESOLVED", "CLOSED"];
const PRIORITIES = ["LOW", "NORMAL", "HIGH"];

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to view tickets" }, { status: 401 });
  const { id } = await params;
  const ticket = await db.supportTicket.findUnique({ where: { id }, include: { messages: { orderBy: { createdAt: "asc" } } } });
  if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  if (ticket.userId !== user.id && !user.roles.includes("ADMIN")) {
    return NextResponse.json({ error: "This ticket belongs to someone else" }, { status: 403 });
  }
  return NextResponse.json({
    ticket: {
      id: ticket.id,
      subject: ticket.subject,
      category: ticket.category,
      priority: ticket.priority,
      status: ticket.status,
      source: ticket.source,
      page: ticket.page,
      createdAt: ticket.createdAt.toISOString(),
      updatedAt: ticket.updatedAt.toISOString(),
      messages: ticket.messages.map((m) => ({
        id: m.id,
        sender: m.sender,
        senderName: m.senderName,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
      })),
    },
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to reply" }, { status: 401 });
  const { id } = await params;

  const ticket = await db.supportTicket.findUnique({ where: { id } });
  if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  const isStaff = user.roles.includes("ADMIN");
  if (ticket.userId !== user.id && !isStaff) {
    return NextResponse.json({ error: "This ticket belongs to someone else" }, { status: 403 });
  }
  if (ticket.status === "CLOSED" && !isStaff) {
    return NextResponse.json({ error: "This ticket is closed — open a new one if you still need help" }, { status: 400 });
  }

  try {
    const body = await req.json();
    const reply = String(body.reply ?? "").trim();
    const status = STATUSES.includes(String(body.status)) ? String(body.status) : null;
    const priority = PRIORITIES.includes(String(body.priority)) ? String(body.priority) : null;

    // Staff may edit the ticket metadata from the admin modal. Keep the
    // public reply contract intact while accepting only known fields.
    const metadata: Record<string, string> = {};
    if (isStaff) {
      for (const key of ["name", "email", "subject", "category", "page", "source"] as const) {
        if (body[key] !== undefined) metadata[key] = String(body[key] ?? "").slice(0, key === "subject" ? 160 : 500);
      }
    }

    let emailStatus: "DISABLED" | "QUEUED" | "SENT" | "FAILED" = "DISABLED";
    if (reply) {
      if (reply.length < 2) return NextResponse.json({ error: "Write a reply first" }, { status: 400 });
      const config = await getSiteConfig();
      const emailOn = config["support.ticketEmailNotifications"] !== false;
      const message = await db.ticketMessage.create({
        data: {
          ticketId: ticket.id,
          sender: isStaff ? "STAFF" : "USER",
          senderName: user.name,
          body: reply.slice(0, 4000),
          emailed: false,
        },
      });
      // staff answers notify the requester (bell + notifications page + email)
      if (isStaff && ticket.userId) {
        await db.notification.create({
          data: {
            userId: ticket.userId,
            type: "SYSTEM",
            title: `Support replied — "${ticket.subject}"`,
            body: reply.slice(0, 140),
            link: `/support/${ticket.id}`,
          },
        });
        if (emailOn) {
          const delivery = await sendEmail({
            to: ticket.email,
            subject: `Support replied — "${ticket.subject}"`,
            body: `${reply.slice(0, 2000)}\n\n— MyPriceLens Support · reply or track this ticket at /support/${ticket.id}`,
            kind: "TICKET",
            relatedId: ticket.id,
          });
          emailStatus = delivery.status;
          if (delivery.status === "SENT") {
            await db.ticketMessage.update({ where: { id: message.id }, data: { emailed: true } });
          }
        }
      }
    } else if (!status && !priority) {
      return NextResponse.json({ error: "Nothing to do — write a reply or pick a status" }, { status: 400 });
    }

    const nextStatus =
      status ?? (reply ? (isStaff ? "STAFF_REPLY" : ticket.status === "RESOLVED" ? "USER_REPLY" : "USER_REPLY") : undefined);

    const updated = await db.supportTicket.update({
      where: { id: ticket.id },
      data: {
        ...metadata,
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(priority ? { priority } : {}),
        updatedAt: new Date(),
      },
    });

    return NextResponse.json({ ok: true, status: updated.status, priority: updated.priority, emailStatus });
  } catch {
    return NextResponse.json({ error: "Could not send the reply" }, { status: 500 });
  }
}
