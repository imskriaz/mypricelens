// Durable outbound email delivery. Every attempt is written before network
// delivery. SMTP can be configured from /admin/config; the existing
// Resend-compatible HTTPS transport remains available through environment
// variables. Unconfigured messages stay honestly QUEUED.
import nodemailer from "nodemailer";
import { getSiteConfig, type SiteConfigMap } from "./config";
import { db } from "./db";

export type EmailKind = "TICKET" | "DIGEST" | "TARGET" | "CLAIM" | "SYSTEM";
export type EmailDelivery = { id: string; status: "QUEUED" | "SENT" | "FAILED"; error?: string };
export type EmailReadiness = {
  configured: boolean;
  transport: "smtp" | "http" | null;
  label: string;
  message: string;
};

type SmtpRuntime = {
  kind: "smtp";
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
  replyTo: string;
  requireTls: boolean;
};

type HttpRuntime = {
  kind: "http";
  endpoint: string;
  apiKey: string;
  from: string;
};

type EmailRuntime = SmtpRuntime | HttpRuntime;
type EmailRow = { id: string; toEmail: string; subject: string; body: string; status: string; attempts?: number; sensitive?: boolean };
const RETRY_DELAY_MS = 5 * 60_000;

function textValue(config: SiteConfigMap, key: string): string {
  return String(config[key] ?? "").trim();
}

function smtpRuntime(config: SiteConfigMap): { runtime: SmtpRuntime | null; problem: string | null } {
  const adminHost = textValue(config, "email.smtpHost");
  const host = adminHost || process.env.SMTP_HOST?.trim() || "";
  const from = textValue(config, "email.from") || process.env.EMAIL_FROM?.trim() || "";
  const user = textValue(config, "email.smtpUser") || process.env.SMTP_USER?.trim() || "";
  const password = textValue(config, "email.smtpPassword") || process.env.SMTP_PASSWORD?.trim() || "";
  const replyTo = textValue(config, "email.smtpReplyTo") || process.env.EMAIL_REPLY_TO?.trim() || "";
  const configuredPort = Number(config["email.smtpPort"]);
  const environmentPort = Number(process.env.SMTP_PORT);
  const port = adminHost && Number.isInteger(configuredPort) && configuredPort > 0
    ? configuredPort
    : Number.isInteger(environmentPort) && environmentPort > 0
    ? environmentPort
    : Number.isInteger(configuredPort) && configuredPort > 0
      ? configuredPort
      : 587;
  const secure = adminHost ? config["email.smtpSecure"] === true : process.env.SMTP_SECURE === "true";

  if (!host || !from) return { runtime: null, problem: "SMTP needs a host and from address." };
  if (port < 1 || port > 65_535) return { runtime: null, problem: "SMTP port must be between 1 and 65535." };
  if (Boolean(user) !== Boolean(password)) {
    return { runtime: null, problem: "SMTP username and password must either both be set or both be empty." };
  }
  const loopback = /^(127\.0\.0\.1|localhost|::1)$/i.test(host);
  const allowInsecureLoopback = process.env.SMTP_ALLOW_INSECURE_LOOPBACK === "true" && process.env.NODE_ENV !== "production" && loopback;
  return { runtime: { kind: "smtp", host, port, secure, user, password, from, replyTo, requireTls: Boolean(user) && !allowInsecureLoopback }, problem: null };
}

function httpRuntime(config: SiteConfigMap): HttpRuntime | null {
  const apiKey = process.env.EMAIL_API_KEY?.trim() || "";
  const from = textValue(config, "email.from") || process.env.EMAIL_FROM?.trim() || "";
  if (!apiKey || !from) return null;
  return {
    kind: "http",
    endpoint: process.env.EMAIL_API_URL?.trim() || "https://api.resend.com/emails",
    apiKey,
    from,
  };
}

async function resolveEmailRuntime(): Promise<{ runtime: EmailRuntime | null; readiness: EmailReadiness }> {
  const config = await getSiteConfig();
  const preference = textValue(config, "email.transport").toLowerCase();
  const smtp = smtpRuntime(config);
  const http = httpRuntime(config);

  if (preference === "smtp") {
    return smtp.runtime
      ? {
          runtime: smtp.runtime,
          readiness: { configured: true, transport: "smtp", label: "SMTP configured", message: "SMTP is ready to attempt delivery." },
        }
      : {
          runtime: null,
          readiness: { configured: false, transport: "smtp", label: "SMTP incomplete", message: smtp.problem ?? "SMTP is not configured." },
        };
  }

  if (preference === "http") {
    return http
      ? {
          runtime: http,
          readiness: { configured: true, transport: "http", label: "Email API configured", message: "The email API is ready to attempt delivery." },
        }
      : {
          runtime: null,
          readiness: { configured: false, transport: "http", label: "Email API incomplete", message: "EMAIL_API_KEY and a from address are required." },
        };
  }

  if (smtp.runtime) {
    return {
      runtime: smtp.runtime,
      readiness: { configured: true, transport: "smtp", label: "SMTP configured", message: "Automatic selection will use SMTP." },
    };
  }
  if (http) {
    return {
      runtime: http,
      readiness: { configured: true, transport: "http", label: "Email API configured", message: "Automatic selection will use the email API." },
    };
  }
  return {
    runtime: null,
    readiness: {
      configured: false,
      transport: null,
      label: "Delivery not configured",
      message: smtp.problem ?? "Configure SMTP here or set the email API environment variables. Messages remain queued until then.",
    },
  };
}

export async function getEmailReadiness(): Promise<EmailReadiness> {
  return (await resolveEmailRuntime()).readiness;
}

export async function emailDeliveryConfigured(): Promise<boolean> {
  return (await getEmailReadiness()).configured;
}

async function sendThroughRuntime(runtime: EmailRuntime, row: EmailRow): Promise<void> {
  if (runtime.kind === "smtp") {
    const transport = nodemailer.createTransport({
      host: runtime.host,
      port: runtime.port,
      secure: runtime.secure,
      requireTLS: runtime.requireTls,
      auth: runtime.user ? { user: runtime.user, pass: runtime.password } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
    });
    try {
      await transport.sendMail({
        from: runtime.from,
        to: row.toEmail,
        replyTo: runtime.replyTo || undefined,
        subject: row.subject,
        text: row.body,
      });
    } finally {
      transport.close();
    }
    return;
  }

  const response = await fetch(runtime.endpoint, {
    method: "POST",
    headers: { authorization: `Bearer ${runtime.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from: runtime.from, to: [row.toEmail], subject: row.subject, text: row.body }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
}

async function deliverRow(row: EmailRow, resolved?: Awaited<ReturnType<typeof resolveEmailRuntime>>): Promise<EmailDelivery & { attempted?: boolean }> {
  if (row.status !== "QUEUED" && row.status !== "FAILED" && !(row.sensitive && row.status === "DISPATCHING")) return { id: row.id, status: row.status as EmailDelivery["status"], attempted: false };
  const runtime = resolved ?? await resolveEmailRuntime();
  if (!runtime.runtime) {
    if (row.sensitive) await db.emailLog.update({ where: { id: row.id }, data: { status: "DISCARDED" } });
    return { id: row.id, status: "QUEUED" };
  }

  // The persisted attempt time is a lease, longer than the transport timeout.
  // A concurrent drain cannot send the same row, and an interrupted worker's
  // queued message becomes eligible again after the lease expires.
  const attemptedAt = new Date();
  const claimed = await db.emailLog.updateMany({
    where: {
      id: row.id,
      status: { in: row.sensitive ? ["DISPATCHING"] : ["QUEUED", "FAILED"] },
      attempts: { lt: 3 },
      OR: [{ lastAttemptAt: null }, { lastAttemptAt: { lte: new Date(attemptedAt.getTime() - RETRY_DELAY_MS) } }],
    },
    data: { status: row.sensitive ? "DISPATCHING" : "QUEUED", attempts: { increment: 1 }, lastAttemptAt: attemptedAt, error: null },
  });
  if (claimed.count !== 1) return { id: row.id, status: "QUEUED", attempted: false };
  try {
    await sendThroughRuntime(runtime.runtime, row);
    await db.emailLog.update({ where: { id: row.id }, data: { status: "SENT", error: null } });
    return { id: row.id, status: "SENT", attempted: true };
  } catch {
    // SMTP responses can echo credentials or message content. Persist only
    // the transport category, never raw provider errors.
    const message = `${runtime.runtime.kind === "smtp" ? "SMTP" : "Email API"} delivery failed`;
    await db.emailLog.update({ where: { id: row.id }, data: { status: row.sensitive ? "DISCARDED" : "FAILED", error: message } }).catch(() => {});
    return { id: row.id, status: "FAILED", error: message, attempted: true };
  }
}

export async function sendEmail(input: {
  to: string;
  subject: string;
  body: string;
  kind?: EmailKind;
  relatedId?: string | null;
  sensitive?: boolean;
}): Promise<EmailDelivery> {
  const to = input.to.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(to)) return { id: "", status: "FAILED", error: "Invalid recipient" };

  const subject = input.subject.slice(0, 200);
  const body = input.body.slice(0, 4000);
  const row = await db.emailLog.create({
    data: {
      toEmail: to,
      subject,
      // One-time credentials must never exist in the durable outbox. Only
      // this caller holds the original body; interrupted dispatches cannot
      // be retried with a stale credential or exposed through the admin log.
      body: input.sensitive ? "[redacted one-time sign-in message]" : body,
      kind: input.kind ?? "SYSTEM",
      relatedId: input.relatedId ?? null,
      status: input.sensitive ? "DISPATCHING" : "QUEUED",
    },
  });

  return deliverRow({ id: row.id, toEmail: to, subject, body, status: row.status, sensitive: input.sensitive });
}

/** Drain messages that were queued while email credentials were unavailable. */
export async function deliverQueuedEmails(limit = 25): Promise<{ attempted: number; sent: number; failed: number; queued: number }> {
  const retryBefore = new Date(Date.now() - RETRY_DELAY_MS);
  const rows = await db.emailLog.findMany({
    where: {
      status: { in: ["QUEUED", "FAILED"] },
      attempts: { lt: 3 },
      OR: [{ lastAttemptAt: null }, { lastAttemptAt: { lte: retryBefore } }],
    },
    orderBy: { createdAt: "asc" },
    take: Math.min(100, Math.max(1, limit)),
  });
  const resolved = await resolveEmailRuntime();
  if (!resolved.runtime) return { attempted: 0, sent: 0, failed: 0, queued: rows.length };
  const results: (EmailDelivery & { attempted?: boolean })[] = [];
  for (const row of rows) results.push(await deliverRow(row, resolved));
  return {
    attempted: results.filter((result) => result.attempted).length,
    sent: results.filter((result) => result.status === "SENT").length,
    failed: results.filter((result) => result.status === "FAILED").length,
    queued: results.filter((result) => result.status === "QUEUED").length,
  };
}

export async function listEmails(take = 60) {
  const rows = await db.emailLog.findMany({ orderBy: { createdAt: "desc" }, take });
  return rows.map((row) => ({
    id: row.id,
    to: row.toEmail,
    subject: row.subject,
    body: row.body,
    kind: row.kind,
    relatedId: row.relatedId,
    status: row.status,
    attempts: row.attempts,
    lastAttemptAt: row.lastAttemptAt?.toISOString() ?? null,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
  }));
}
