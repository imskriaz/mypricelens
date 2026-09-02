import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { sendEmail } from "@/lib/email";

// POST /api/providers/claim — a signed-in user claims a provider directory
// entry (manufacturer, cold storage, distributor…). The claim lands as
// PENDING for staff review in /admin/sources → Directory, an email receipt
// is written to the outbox, and a PARTNERSHIP ticket opens the conversation.
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to claim a provider listing", needAuth: true }, { status: 401 });
  }
  try {
    const body = await req.json();
    const providerId = String(body.providerId ?? "");
    const note = String(body.note ?? "").trim().slice(0, 500) || null;
    const provider = await db.provider.findUnique({ where: { id: providerId }, include: { country: true } });

    if (!provider) return NextResponse.json({ error: "Provider not found" }, { status: 404 });
    if (provider.status !== "ACTIVE") return NextResponse.json({ error: "This listing is not active" }, { status: 400 });
    if (provider.claimStatus === "APPROVED") {
      return NextResponse.json({ error: "This listing is already claimed" }, { status: 409 });
    }
    if (provider.claimStatus === "PENDING" && provider.claimedById === user.id) {
      return NextResponse.json({ error: "Your claim is already under review" }, { status: 409 });
    }

    await db.provider.update({
      where: { id: provider.id },
      data: { claimedById: user.id, claimStatus: "PENDING", claimedAt: new Date() },
    });

    // open a trackable ticket for the claim
    const ticket = await db.supportTicket.create({
      data: {
        userId: user.id,
        email: user.email,
        name: user.name,
        subject: `Provider claim — ${provider.name}`,
        category: "PARTNERSHIP",
        priority: "NORMAL",
        status: "OPEN",
        page: `/${provider.country.slug}/providers`,
        source: "SUPPORT",
        messages: {
          create: {
            sender: "USER",
            senderName: user.name,
            body:
              `I'd like to claim the "${provider.name}" listing (${provider.type.toLowerCase()} — ${provider.location ?? "location n/a"}).` +
              (note ? `\n\n${note}` : "") +
              `\n\nClaim submitted from the Providers directory. Contact email on file: ${user.email}.`,
          },
        },
      },
    });

    // email receipt (outbox)
    await sendEmail({
      to: user.email,
      subject: `Claim received — ${provider.name}`,
      body: `Hi ${user.name},\n\nWe received your claim for the "${provider.name}" listing. Our team checks the contact email against the provider's public records, then approves it in the directory. You'll get an email here when it's decided.\n\n— PriceLens`,
      kind: "CLAIM",
      relatedId: provider.id,
    });

    return NextResponse.json({ ok: true, claimStatus: "PENDING", ticketId: ticket.id });
  } catch {
    return NextResponse.json({ error: "Could not submit the claim" }, { status: 500 });
  }
}
