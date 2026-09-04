// Durable outbound email delivery. Every attempt is written before network
// delivery. When EMAIL_API_KEY/FROM are configured, messages are delivered via
// the Resend-compatible HTTPS API; otherwise they remain honestly QUEUED.
import { db } from "./db";

export type EmailKind = "TICKET" | "DIGEST" | "TARGET" | "CLAIM" | "SYSTEM";
export type EmailDelivery = { id: string; status: "QUEUED" | "SENT" | "FAILED"; error?: string };

export function emailDeliveryConfigured(): boolean {
  return Boolean(process.env.EMAIL_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());
}

type EmailRow = { id: string; toEmail: string; subject: string; body: string; status: string };

async function deliverRow(row: EmailRow): Promise<EmailDelivery> {
  if (row.status !== "QUEUED") return { id: row.id, status: row.status as EmailDelivery["status"] };
  if (!emailDeliveryConfigured()) return { id: row.id, status: "QUEUED" };
  try {
    const endpoint = process.env.EMAIL_API_URL?.trim() || "https://api.resend.com/emails";
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.EMAIL_API_KEY!.trim()}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM!.trim(), to: [row.toEmail], subject: row.subject, text: row.body }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
    await db.emailLog.update({ where: { id: row.id }, data: { status: "SENT" } });
    return { id: row.id, status: "SENT" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email delivery failed";
    await db.emailLog.update({ where: { id: row.id }, data: { status: "FAILED" } }).catch(() => {});
    return { id: row.id, status: "FAILED", error: message };
  }
}

export async function sendEmail(input: {
  to: string;
  subject: string;
  body: string;
  kind?: EmailKind;
  relatedId?: string | null;
}): Promise<EmailDelivery> {
  const to = input.to.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(to)) return { id: "", status: "FAILED", error: "Invalid recipient" };

  const row = await db.emailLog.create({
    data: {
      toEmail: to,
      subject: input.subject.slice(0, 200),
      body: input.body.slice(0, 4000),
      kind: input.kind ?? "SYSTEM",
      relatedId: input.relatedId ?? null,
      status: "QUEUED",
    },
  });

  return deliverRow({ id: row.id, toEmail: to, subject: input.subject.slice(0, 200), body: input.body.slice(0, 4000), status: row.status });
}

/** Drain messages that were queued while email credentials were unavailable. */
export async function deliverQueuedEmails(limit = 25): Promise<{ attempted: number; sent: number; failed: number; queued: number }> {
  const rows = await db.emailLog.findMany({ where: { status: "QUEUED" }, orderBy: { createdAt: "asc" }, take: Math.min(100, Math.max(1, limit)) });
  if (!emailDeliveryConfigured()) return { attempted: 0, sent: 0, failed: 0, queued: rows.length };
  const results = await Promise.all(rows.map((row) => deliverRow(row)));
  return {
    attempted: results.length,
    sent: results.filter((result) => result.status === "SENT").length,
    failed: results.filter((result) => result.status === "FAILED").length,
    queued: results.filter((result) => result.status === "QUEUED").length,
  };
}

export async function listEmails(take = 60) {
  const rows = await db.emailLog.findMany({ orderBy: { createdAt: "desc" }, take });
  return rows.map((r) => ({
    id: r.id, to: r.toEmail, subject: r.subject, body: r.body, kind: r.kind,
    relatedId: r.relatedId, status: r.status, createdAt: r.createdAt.toISOString(),
  }));
}
