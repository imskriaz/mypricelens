// Auth — PASSWORDLESS. Sign-in codes (OTP) are issued by email request and
// verified once; sessions are DB-backed with an httpOnly cookie.
// There is NO password field anywhere in the product. The passwordHash column
// only exists for legacy seeded rows and is never read by the UI flows.
import { randomBytes, randomInt, createHash } from "crypto";
import { cookies, headers } from "next/headers";
import { db } from "./db";
import { sendEmail } from "./email";

export const SESSION_COOKIE = "pl_session";
const SESSION_DAYS = 30;
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type BearerSession = {
  token: string;
  expiresAt: string;
};

async function createSessionRecord(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await db.session.create({ data: { token: tokenHash(token), userId, expiresAt } });
  return { token, expiresAt };
}

export async function createSession(userId: string): Promise<void> {
  const { token, expiresAt } = await createSessionRecord(userId);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function createBearerSession(userId: string): Promise<BearerSession> {
  const { token, expiresAt } = await createSessionRecord(userId);
  return { token, expiresAt: expiresAt.toISOString() };
}

async function getRequestSessionToken(): Promise<string | null> {
  const authorization = (await headers()).get("authorization")?.trim() ?? "";
  const bearer = /^Bearer\s+([a-f0-9]{64})$/i.exec(authorization)?.[1];
  if (bearer) return bearer;
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = await getRequestSessionToken();
  if (token) {
    await db.session.deleteMany({ where: { token: tokenHash(token) } });
  }
  jar.delete(SESSION_COOKIE);
}

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string; // ACTIVE role — what the user operates as right now
  roles: string[]; // every granted role (same user can be customer + admin + shopowner + producer)
  handle: string | null;
  avatarEmoji: string;
  locale: string;
};

function toSessionUser(u: {
  id: string; name: string; email: string; phone: string | null; role: string;
  roles: string; handle: string | null; avatarEmoji: string; locale: string;
}): SessionUser {
  let parsed: string[] = [];
  try { parsed = JSON.parse(u.roles ?? "[]"); } catch { parsed = []; }
  const roles = parsed.length ? parsed : [u.role];
  if (!roles.includes(u.role)) roles.push(u.role);
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone,
    role: u.role, roles, handle: u.handle, avatarEmoji: u.avatarEmoji, locale: u.locale,
  };
}

// generate a unique public handle (first email prefix + counter on collision)
async function uniqueHandle(name: string): Promise<string> {
  const base =
    name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 14) ||
    "member";
  let h = base;
  let i = 0;
  while (i < 20) {
    const taken = await db.user.findFirst({ where: { handle: h }, select: { id: true } });
    if (!taken) return h;
    i++;
    h = `${base}${i}`;
  }
  return `${base}${Date.now().toString(36).slice(-4)}`;
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = await getRequestSessionToken();
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { token: tokenHash(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt < new Date()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  if (!session.user.active) return null;
  return toSessionUser(session.user);
}

export async function requireAdmin(): Promise<SessionUser | null> {
  const user = await getCurrentUser();
  if (!user || !user.roles.includes("ADMIN")) return null;
  return user;
}

// any-of role guard — a user with several granted roles passes for each of them
export async function requireRole(...allowed: string[]): Promise<SessionUser | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  if (allowed.some((r) => user.roles.includes(r))) return user;
  return null;
}

// ---------------------------------------------------------------------------
// One-time sign-in codes (passwordless)
// ---------------------------------------------------------------------------
export type IssuedCode = {
  ok: true;
  email: string;
  isNewUser: boolean;
  devCode: string | null; // shown on screen in demo mode (no SMTP here)
  expiresInMin: number;
};

// Rate limit: max 5 live codes per email per hour
async function liveCodeCount(email: string): Promise<number> {
  const since = new Date(Date.now() - 3600 * 1000);
  return db.loginCode.count({
    where: { email, createdAt: { gte: since }, usedAt: null },
  });
}

export async function issueLoginCode(input: {
  email: string;
  name?: string;
  phone?: string;
  purpose?: "LOGIN" | "GUEST_CONFIRM";
  devDisplay?: boolean;
}): Promise<IssuedCode | { ok: false; error: string; status: number }> {
  const email = String(input.email ?? "").trim().toLowerCase();
  const name = String(input.name ?? "").trim();
  const phone = String(input.phone ?? "").trim() || null;
  const purpose = input.purpose ?? "LOGIN";

  if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "Enter a valid email", status: 400 };
  if (name && name.length < 2) return { ok: false, error: "Name is too short", status: 400 };

  const existing = await db.user.findUnique({ where: { email } });
  if (existing && !existing.active) return { ok: false, error: "This account is disabled", status: 403 };
  if (!existing && purpose === "LOGIN" && !name) {
    return { ok: false, error: "Add your name so we can create the account", status: 400 };
  }

  if ((await liveCodeCount(email)) >= 5) {
    return { ok: false, error: "Too many codes requested — try again in a few minutes", status: 429 };
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.loginCode.create({
    data: {
      email,
      code,
      purpose,
      name: existing ? existing.name : name || null,
      phone: existing ? existing.phone : phone,
      expiresAt: new Date(Date.now() + CODE_MINUTES * 60 * 1000),
    },
  });

  const delivery = await sendEmail({
    to: email,
    subject: "Your PriceLens sign-in code",
    body: `Your PriceLens sign-in code is ${code}. It expires in ${CODE_MINUTES} minutes. If you did not request it, ignore this message.`,
    kind: "SYSTEM",
  });
  if (input.devDisplay === false && delivery.status !== "SENT") {
    return { ok: false, error: "Email delivery is unavailable. Please try again later.", status: 503 };
  }

  // Local development may display the code only when explicitly enabled.
  return {
    ok: true,
    email,
    isNewUser: !existing,
    devCode: input.devDisplay === false ? null : code,
    expiresInMin: CODE_MINUTES,
  };
}

export async function verifyLoginCode(
  email: string,
  code: string,
  options: { createSession?: boolean } = {},
): Promise<{ ok: true; user: { id: string; name: string; email: string; role: string; roles: string[] }; created: boolean } | { ok: false; error: string; status: number }> {
  const norm = String(email ?? "").trim().toLowerCase();
  const digits = String(code ?? "").replace(/\D/g, "");
  if (!digits || digits.length !== 6) return { ok: false, error: "Enter the 6-digit code", status: 400 };

  const rows = await db.loginCode.findMany({
    where: { email: norm, usedAt: null },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  const live = rows.find((r) => r.expiresAt > new Date() && r.attempts < MAX_ATTEMPTS);
  if (!live) return { ok: false, error: "No active code — request a new one", status: 401 };

  if (live.code !== digits) {
    await db.loginCode.update({ where: { id: live.id }, data: { attempts: { increment: 1 } } });
    return { ok: false, error: "That code doesn't match — check your email", status: 401 };
  }

  await db.loginCode.update({ where: { id: live.id }, data: { usedAt: new Date() } });

  // find-or-create the account (passwordless — no password ever)
  let user = await db.user.findUnique({ where: { email: norm } });
  let created = false;
  if (!user) {
    const name = live.name?.trim() || norm.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
    user = await db.user.create({
      data: { email: norm, name, phone: live.phone, role: "USER", roles: JSON.stringify(["USER"]), handle: await uniqueHandle(name), passwordHash: "otp" },
    });
    created = true;
  } else if (!user.active) {
    return { ok: false, error: "This account is disabled", status: 403 };
  }

  if (options.createSession !== false) await createSession(user.id);
  return { ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role, roles: JSON.parse(user.roles ?? "[]") }, created };
}

// ---------------------------------------------------------------------------
// Guest submission helper — "create & auto-login on submit", passwordless.
//   · NEW email      → account created immediately, user signed in.
//   · EXISTING email → a confirmation code is issued and the client asks for
//     it inline (once). After verifying, the client re-submits signed in.
// ---------------------------------------------------------------------------
export type GuestFieldsInput = {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
};

export async function resolveGuestUser(
  guest: GuestFieldsInput,
  devDisplay = true
): Promise<
  | { ok: true; user: { id: string; name: string; email: string; role: string; roles: string[] }; created: boolean }
  | { ok: false; error: string; status: number }
  | { ok: false; otpRequired: true; email: string; devCode: string | null; error: string; status: number }
> {
  const name = String(guest.name ?? "").trim();
  const email = String(guest.email ?? "").trim().toLowerCase();
  const phone = String(guest.phone ?? "").trim() || null;

  if (name.length < 2) return { ok: false, error: "Name is too short", status: 400 };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "Enter a valid email", status: 400 };

  const existing = await db.user.findUnique({ where: { email } });
  if (!existing) {
    const user = await db.user.create({
      data: { name, email, phone, role: "USER", roles: JSON.stringify(["USER"]), handle: await uniqueHandle(name), passwordHash: "otp" },
    });
    await createSession(user.id);
    return { ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role, roles: ["USER"] }, created: true };
  }
  if (!existing.active) return { ok: false, error: "This account is disabled", status: 403 };

  // existing email → confirm with a one-time code (no password exists)
  const issued = await issueLoginCode({ email, name, phone: phone ?? undefined, purpose: "GUEST_CONFIRM", devDisplay: devDisplay });
  if (!issued.ok) return { ok: false, error: issued.error, status: issued.status };
  return {
    ok: false,
    otpRequired: true,
    email,
    devCode: issued.devCode,
    error: `${email} already has an account — enter the code we just sent to confirm it's you.`,
    status: 200,
  };
}
