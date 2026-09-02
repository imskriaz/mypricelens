// Email outbox — ticket notifications, price-digest mails, claim receipts.
//
// There is no SMTP provider in this environment, so emails are "sent" into the
// EmailLog table (visible in /admin/support → Emails tab) and marked SENT
// (simulated). To use a real mailer later, swap the body of sendEmail() for
// your provider call — every caller stays unchanged.
import { db } from "./db";

export type EmailKind = "TICKET" | "DIGEST" | "TARGET" | "CLAIM" | "SYSTEM";

export async function sendEmail(input: {
  to: string;
  subject: string;
  body: string;
  kind?: EmailKind;
  relatedId?: string | null;
}): Promise<void> {
  const to = input.to.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(to)) return; // never log junk addresses
  try {
    await db.emailLog.create({
      data: {
        toEmail: to,
        subject: input.subject.slice(0, 200),
        body: input.body.slice(0, 4000),
        kind: input.kind ?? "SYSTEM",
        relatedId: input.relatedId ?? null,
        status: "SENT", // simulated send (see header note)
      },
    });
  } catch {
    // outbox logging must never break the caller's flow
  }
}

export async function listEmails(take = 60) {
  const rows = await db.emailLog.findMany({
    orderBy: { createdAt: "desc" },
    take,
  });
  return rows.map((r) => ({
    id: r.id,
    to: r.toEmail,
    subject: r.subject,
    body: r.body,
    kind: r.kind,
    relatedId: r.relatedId,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
  }));
}
