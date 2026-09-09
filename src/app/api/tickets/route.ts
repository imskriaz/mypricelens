import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, resolveGuestUser } from "@/lib/auth";
import { getSiteConfig, isOtpDevDisplayEnabled } from "@/lib/config";
import { sendEmail } from "@/lib/email";

// POST /api/tickets — open a support ticket.
// Signed-in users file under their account; guests give email + phone and may
// add a name. An account is created & signed in so the thread is trackable
// (all guest emails get the one-time-code challenge before any write).
const CATEGORIES = ["QUESTION", "PRICING", "BUG", "ACCOUNT", "PARTNERSHIP", "OTHER"];
const PRIORITIES = ["LOW", "NORMAL", "HIGH"];

export async function POST(req: NextRequest) {
  const config = await getSiteConfig();
  if (config["support.ticketsEnabled"] === false) {
    return NextResponse.json({ error: "Support tickets are currently disabled" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const subject = String(body.subject ?? "").trim();
    const category = CATEGORIES.includes(String(body.category)) ? String(body.category) : "QUESTION";
    const priority = PRIORITIES.includes(String(body.priority)) ? String(body.priority) : "NORMAL";
    const message = String(body.message ?? "").trim();
    const page = body.page ? String(body.page).slice(0, 200) : null;
    const source = String(body.source ?? "SUPPORT") === "CHATBOT" ? "CHATBOT" : "SUPPORT";

    if (subject.length < 4) return NextResponse.json({ error: "Give your ticket a subject" }, { status: 400 });
    if (message.length < 10) return NextResponse.json({ error: "Describe the issue in a little more detail" }, { status: 400 });

    let user = await getCurrentUser();
    let accountCreated = false;

    if (!user) {
      const guestEmail = String(body.email ?? "").trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(guestEmail)) return NextResponse.json({ error: "Enter a valid email so we can reply" }, { status: 400 });
      const guestName = String(body.name ?? "").trim();

      const guest = await resolveGuestUser(
        { name: guestName, email: guestEmail, phone: body.phone ? String(body.phone).trim() : undefined },
        isOtpDevDisplayEnabled(config, process.env.NODE_ENV, guestEmail)
      );
      if ("otpRequired" in guest && guest.otpRequired) {
        return NextResponse.json(
          { otpRequired: true, email: guest.email, devCode: guest.devCode, error: guest.error },
          { status: 200 }
        );
      }
      if (guest.ok) {
        user = { id: guest.user.id, name: guest.user.name, email: guest.user.email, role: guest.user.role, roles: guest.user.roles ?? [guest.user.role], capabilities: { shopOwner: false, claimedProvider: false, producer: false }, phone: null, handle: null, avatarEmoji: "🙂", locale: "en" };
        accountCreated = guest.created;
      } else if (!("otpRequired" in guest)) {
        return NextResponse.json({ error: guest.error }, { status: guest.status });
      }
    }

    const ticket = await db.supportTicket.create({
      data: {
        userId: user!.id,
        email: user!.email,
        name: user!.name,
        subject: subject.slice(0, 160),
        category,
        priority,
        status: "OPEN",
        page,
        source,
        messages: {
          create: { sender: "USER", senderName: user!.name, body: message.slice(0, 4000) },
        },
      },
      include: { messages: true },
    });

    // Confirmation is always durable in the outbox. The response reports the
    // actual transport state so the UI never calls a queued message "sent".
    let emailStatus: "DISABLED" | "QUEUED" | "SENT" | "FAILED" = "DISABLED";
    if (config["support.ticketEmailNotifications"] !== false) {
      const delivery = await sendEmail({
        to: ticket.email,
        subject: `We received your ticket — "${ticket.subject}"`,
        body: `Hi ${ticket.name},\n\nWe got your ticket and the support team is on it. You'll get an email here every time we reply; the live thread is at /support/${ticket.id}.\n\n— MyPriceLens Support`,
        kind: "TICKET",
        relatedId: ticket.id,
      });
      emailStatus = delivery.status;
    }

    return NextResponse.json({
      ok: true,
      id: ticket.id,
      accountCreated,
      emailStatus,
      ticket: { id: ticket.id, subject: ticket.subject, status: ticket.status, category: ticket.category },
    });
  } catch {
    return NextResponse.json({ error: "Could not open the ticket — please try again" }, { status: 500 });
  }
}

// GET /api/tickets — my tickets (signed in)
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ signedIn: false, tickets: [] });
  const tickets = await db.supportTicket.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    take: 50,
    include: { messages: { select: { sender: true, createdAt: true } } },
  });
  return NextResponse.json({
    signedIn: true,
    tickets: tickets.map((t) => ({
      id: t.id,
      subject: t.subject,
      category: t.category,
      priority: t.priority,
      status: t.status,
      source: t.source,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      replies: t.messages.filter((m) => m.sender !== "USER").length,
    })),
  });
}
