// Email/phone OTP and password authentication with DB-backed sessions.
import { randomBytes, randomInt, createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { db } from "./db";
import { sendEmail } from "./email";
import { isLocalAccountEmail } from "./local-account";
import { hashPassword, verifyPassword } from "./password";
import { findPhoneUser, normalizePhone } from "./phone";
import { sendLoginSms } from "./sms";
export { hashPassword } from "./password";

export const SESSION_COOKIE = "pl_session";
const SESSION_DAYS = 30;
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

export async function signInWithPassword(identifier: string, password: string, options: { createSession?: boolean } = {}) {
  const value = identifier.trim().toLowerCase();
  if (value.length > 254 || password.length < 6 || password.length > 256) return { ok: false as const, error: "Enter valid sign-in details", status: 400 };
  const phone = normalizePhone(value);
  const user = value.includes("@") ? await db.user.findUnique({ where: { email: value } }) : phone ? await findPhoneUser(phone) : null;
  const subject = tokenHash(user ? `user:${user.id}` : `unknown:${phone ?? value}`);
  const reserved = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtext(${`password:${subject}`}))`;
    await tx.authAttempt.deleteMany({ where: { subject, createdAt: { lt: new Date(Date.now() - 15 * 60_000) } } });
    if (await tx.authAttempt.count({ where: { subject } }) >= MAX_ATTEMPTS) return null;
    return tx.authAttempt.create({ data: { subject } });
  });
  if (!reserved) return { ok: false as const, error: "Too many sign-in attempts. Try again in 15 minutes.", status: 429 };
  const valid = await verifyPassword(password, user?.passwordHash ?? "otp");
  if (!user?.active || !valid) return { ok: false as const, error: "Invalid sign-in details", status: 401 };
  await db.authAttempt.delete({ where: { id: reserved.id } });
  if (options.createSession !== false) await createSession(user.id);
  return { ok: true as const, user: toSessionUser(user) };
}

/** Create a password account when one-time-code delivery is unavailable. */
export async function registerWithPassword(input: { email: string; phone: string; name: string; password: string }) {
  const email = input.email.trim().toLowerCase();
  const phone = normalizePhone(input.phone);
  const name = input.name.trim();
  if (!/^\S+@\S+\.\S+$/.test(email) || !phone || name.length < 2 || name.length > 100 || input.password.length < 6 || input.password.length > 256) {
    return { ok: false as const, error: "Enter your full name, a valid email and phone number, and a password of at least 6 characters", status: 400 };
  }
  const [emailUser, phoneUser] = await Promise.all([
    db.user.findUnique({ where: { email } }),
    findPhoneUser(phone),
  ]);
  if (emailUser || phoneUser) return { ok: false as const, error: "An account already exists for this email or phone. Sign in instead.", status: 409 };
  const user = await db.user.create({ data: { email, phone, name, role: "USER", roles: JSON.stringify(["USER"]), handle: await uniqueHandle(name), passwordHash: await hashPassword(input.password) } });
  await createSession(user.id);
  return { ok: true as const, user: toSessionUser(user), created: true };
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function hashLoginCode(code: string): string {
  const secret = process.env.AUTH_CODE_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error("AUTH_CODE_SECRET must be configured with at least 32 characters");
  return createHmac("sha256", secret).update(code).digest("hex");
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
  role: string; // platform access role; business capabilities are derived from owned records
  roles: string[]; // platform access roles plus derived business capabilities
  capabilities: AccountCapabilities;
  handle: string | null;
  avatarEmoji: string;
  locale: string;
};

export type AccountCapabilities = {
  shopOwner: boolean;
  claimedProvider: boolean;
  producer: boolean;
};

const PLATFORM_ROLES = ["MODERATOR", "ADMIN", "SUPER_ADMIN"] as const;

function storedPlatformRoles(role: string, rolesJson: string): string[] {
  let parsed: string[] = [];
  try {
    const value = JSON.parse(rolesJson ?? "[]");
    parsed = Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    parsed = [];
  }
  const granted = new Set([role, ...parsed]);
  return ["USER", ...PLATFORM_ROLES.filter((item) => granted.has(item))];
}

export async function getAccountCapabilities(userId: string): Promise<AccountCapabilities> {
  const [ownedShops, claimedProviders, producerOffers] = await Promise.all([
    db.shop.count({ where: { ownerId: userId, status: "ACTIVE" } }),
    db.provider.count({ where: { claimedById: userId, claimStatus: "APPROVED", status: "ACTIVE" } }),
    db.producerOffer.count({ where: { producerId: userId } }),
  ]);
  return {
    shopOwner: ownedShops > 0,
    claimedProvider: claimedProviders > 0,
    producer: producerOffers > 0,
  };
}

export async function getAccountRoles(userId: string, role: string, rolesJson: string): Promise<string[]> {
  const capabilities = await getAccountCapabilities(userId);
  return [
    ...storedPlatformRoles(role, rolesJson),
    ...(capabilities.shopOwner ? ["SHOP_OWNER"] : []),
    ...(capabilities.claimedProvider ? ["PROVIDER"] : []),
    ...(capabilities.producer ? ["PRODUCER"] : []),
  ];
}

function toSessionUser(u: {
  id: string; name: string; email: string; phone: string | null; role: string;
  roles: string; handle: string | null; avatarEmoji: string; locale: string;
}): SessionUser {
  const roles = storedPlatformRoles(u.role, u.roles);
  const role = PLATFORM_ROLES.includes(u.role as (typeof PLATFORM_ROLES)[number]) ? u.role : "USER";
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone,
    role, roles, capabilities: { shopOwner: false, claimedProvider: false, producer: false },
    handle: u.handle, avatarEmoji: u.avatarEmoji, locale: u.locale,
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

// React's cache lasts for one server render; sessions are never shared across requests.
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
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
  const user = toSessionUser(session.user);
  const capabilities = await getAccountCapabilities(user.id);
  const roles = [
    ...user.roles,
    ...(capabilities.shopOwner ? ["SHOP_OWNER"] : []),
    ...(capabilities.claimedProvider ? ["PROVIDER"] : []),
    ...(capabilities.producer ? ["PRODUCER"] : []),
  ];
  return { ...user, roles, capabilities };
});

export async function requireAdmin(): Promise<SessionUser | null> {
  const user = await getCurrentUser();
  if (!user || !user.roles.some((r) => ["MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(r))) return null;
  return user;
}

export function isSuperAdmin(user: SessionUser): boolean {
  return user.roles.includes("SUPER_ADMIN") || user.role === "SUPER_ADMIN";
}

/** Country scope for admin and moderator users. Super admins are global. */
export async function getAdminCountryIds(user: SessionUser): Promise<string[] | null> {
  if (isSuperAdmin(user)) return null;
  const rows = await db.adminCountry.findMany({ where: { userId: user.id }, select: { countryId: true } });
  return rows.map((r) => r.countryId);
}

export async function canManageCountry(user: SessionUser, countryId: string): Promise<boolean> {
  if (isSuperAdmin(user)) return true;
  return Boolean(await db.adminCountry.findFirst({ where: { userId: user.id, countryId } }));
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
  phone?: string;
  channel?: "email" | "sms";
  isNewUser: boolean;
  devCode: string | null; // shown only in explicitly enabled local development
  deliveryStatus: "QUEUED" | "SENT" | "FAILED";
  expiresInMin: number;
};

export async function issueLoginCode(input: {
  email: string;
  name?: string;
  phone?: string;
  password?: string;
  passwordConfirmation?: string;
  purpose?: "LOGIN" | "GUEST_CONFIRM";
  devDisplay?: boolean;
  channel?: "EMAIL" | "SMS";
}): Promise<IssuedCode | { ok: false; error: string; status: number }> {
  const email = String(input.email ?? "").trim().toLowerCase();
  const name = String(input.name ?? "").trim();
  const password = typeof input.password === "string" ? input.password : "";
  const passwordConfirmation = typeof input.passwordConfirmation === "string" ? input.passwordConfirmation : "";
  const phone = input.phone ? normalizePhone(input.phone) : null;
  const channel = input.channel ?? "EMAIL";
  const purpose = input.purpose ?? "LOGIN";
  const devDisplay = process.env.NODE_ENV !== "production" && input.devDisplay === true && isLocalAccountEmail(email);

  if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "Enter a valid email", status: 400 };
  if (name && (name.length < 2 || name.length > 100)) return { ok: false, error: "Enter your name (2–100 characters)", status: 400 };
  if (password && !name) return { ok: false, error: "Name is required to create an account", status: 400 };
  if (password && (password.length < 6 || password.length > 256)) return { ok: false, error: "Password must be at least 6 characters", status: 400 };
  if (password || passwordConfirmation) {
    if (!password || password !== passwordConfirmation) return { ok: false, error: "Passwords do not match", status: 400 };
  }

  const existing = await db.user.findUnique({ where: { email } });
  if (existing && !existing.active) return { ok: false, error: "This account is disabled", status: 403 };
  // A new passwordless account needs a verified recovery/contact phone before
  // any other registration field is considered complete. Keeping this check
  // ahead of the display-name check makes the API contract explicit for
  // clients that progressively collect registration fields.
  if (!existing && !phone) return { ok: false, error: "Phone is required to create an account", status: 400 };
  if (!existing && input.phone && !phone) {
    return { ok: false, error: "Enter an international phone number including + and country code", status: 400 };
  }
  if (channel === "SMS" && (!existing || !phone || (await findPhoneUser(phone))?.id !== existing.id)) return { ok: false, error: "Phone sign-in is unavailable for these details", status: 401 };

  // Derive the password before opening the reservation transaction so the
  // expensive scrypt work never holds the per-email advisory lock.
  const registrationPasswordHash = !existing && password ? await hashPassword(password) : null;
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const loginCode = await db.$transaction(async (tx) => {
    // Serialize reservations for this address across app processes. Replaced
    // and consumed codes still count toward the hourly delivery limit.
    await tx.$queryRaw`SELECT true AS locked FROM pg_advisory_xact_lock(hashtext(${`otp:${email}`}))`;
    const count = await tx.loginCode.count({
      where: { email, createdAt: { gte: new Date(Date.now() - 3600 * 1000) } },
    });
    if (count >= 5) return null;
    // Invalidate on reservation under the same lock. Delivery completions can
    // arrive out of order; an older request must never invalidate a newer code.
    await tx.loginCode.updateMany({ where: { email, usedAt: null }, data: { usedAt: new Date() } });
    return tx.loginCode.create({
      data: {
        email,
        channel,
        code: hashLoginCode(code),
        purpose,
        name: existing ? existing.name : name || null,
        phone: channel === "SMS" ? phone : existing ? existing.phone : phone,
        passwordHash: registrationPasswordHash,
        expiresAt: new Date(Date.now() + CODE_MINUTES * 60 * 1000),
      },
    });
  });
  if (!loginCode) return { ok: false, error: "Too many codes requested — try again in an hour", status: 429 };

  const delivery = channel === "SMS" ? { id: null, status: await sendLoginSms(phone!, code) ? "SENT" as const : "FAILED" as const } : await sendEmail({
    to: email,
    subject: "Your MyPriceLens sign-in code",
    body: `Your MyPriceLens sign-in code is ${code}. It expires in ${CODE_MINUTES} minutes. If you did not request it, ignore this message.`,
    kind: "SYSTEM",
    sensitive: true,
  });
  if (delivery.id) {
    if (delivery.status === "SENT") {
      await db.emailLog.update({ where: { id: delivery.id }, data: { body: "[redacted one-time sign-in message]" } }).catch(() => {});
    } else {
      await db.emailLog.update({ where: { id: delivery.id }, data: { status: "DISCARDED", body: "[redacted undelivered one-time sign-in message]" } }).catch(() => {});
    }
  }
  if (!devDisplay && delivery.status !== "SENT") {
    // Do not leave unusable live codes behind: repeated provider outages must
    // not consume the per-address rate limit or create verifiable codes that
    // were never delivered.
    await db.loginCode.delete({ where: { id: loginCode.id } }).catch(() => {});
    return { ok: false, error: channel === "SMS" ? "SMS delivery is unavailable. Use email or password sign-in, or try again later." : "Email delivery is unavailable. Please try again later.", status: 503 };
  }

  // Local development may display the code only when explicitly enabled.
  return {
    ok: true,
    email,
    ...(channel === "SMS" ? { phone: phone!, channel: "sms" as const } : { channel: "email" as const }),
    isNewUser: !existing,
    devCode: devDisplay ? code : null,
    deliveryStatus: delivery.status,
    expiresInMin: CODE_MINUTES,
  };
}

export async function verifyLoginCode(
  email: string,
  code: string,
  options: { createSession?: boolean; channel?: "EMAIL" | "SMS"; phone?: string } = {},
): Promise<{ ok: true; user: { id: string; name: string; email: string; role: string; roles: string[] }; created: boolean } | { ok: false; error: string; status: number }> {
  const norm = String(email ?? "").trim().toLowerCase();
  const digits = String(code ?? "").replace(/\D/g, "");
  if (!digits || digits.length !== 6) return { ok: false, error: "Enter the 6-digit code", status: 400 };

  const rows = await db.loginCode.findMany({
    where: { email: norm, usedAt: null, channel: options.channel ?? "EMAIL", ...(options.channel === "SMS" ? { phone: options.phone } : {}) },
    orderBy: { createdAt: "desc" },
    take: 5,
  });
  const live = rows.find((r) => r.expiresAt > new Date() && r.attempts < MAX_ATTEMPTS);
  if (!live) return { ok: false, error: "No active code — request a new one", status: 401 };

  const expected = Buffer.from(hashLoginCode(digits), "utf8");
  const actual = Buffer.from(live.code, "utf8");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    await db.loginCode.update({ where: { id: live.id }, data: { attempts: { increment: 1 } } });
    return { ok: false, error: "That code doesn't match — check your message", status: 401 };
  }

  // Claim the code atomically. Concurrent verification requests must not both
  // create sessions from the same one-time credential.
  const claimed = await db.loginCode.updateMany({
    where: {
      id: live.id,
      usedAt: null,
      expiresAt: { gt: new Date() },
      attempts: { lt: MAX_ATTEMPTS },
    },
    data: { usedAt: new Date() },
  });
  if (claimed.count !== 1) return { ok: false, error: "That code was already used — request a new one", status: 401 };

  // Email verification may create an account; SMS only signs into its owner.
  let user = await db.user.findUnique({ where: { email: norm } });
  let created = false;
  if (!user) {
    if (options.channel === "SMS") return { ok: false, error: "Phone sign-in is unavailable for these details", status: 401 };
    const name = live.name?.trim() || norm.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
    user = await db.user.create({
      data: { email: norm, name, phone: live.phone, role: "USER", roles: JSON.stringify(["USER"]), handle: await uniqueHandle(name), passwordHash: live.passwordHash ?? "otp" },
    });
    created = true;
  } else if (!user.active) {
    return { ok: false, error: "This account is disabled", status: 403 };
  }

  if (options.createSession !== false) await createSession(user.id);
  return { ok: true, user: { id: user.id, name: user.name, email: user.email, role: user.role, roles: JSON.parse(user.roles ?? "[]") }, created };
}

// ---------------------------------------------------------------------------
// Guest submission helper — confirm email ownership before any account or
// domain row is created. After verification, the client re-submits signed in.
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

  if (name.length < 2 || name.length > 100) return { ok: false, error: "Enter your name (2–100 characters)", status: 400 };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "Enter a valid email", status: 400 };

  const issued = await issueLoginCode({ email, name, phone: phone ?? undefined, purpose: "GUEST_CONFIRM", devDisplay: devDisplay });
  if (!issued.ok) return { ok: false, error: issued.error, status: issued.status };
  return {
    ok: false,
    otpRequired: true,
    email,
    devCode: issued.devCode,
    error: issued.deliveryStatus === "SENT"
      ? `Enter the code we sent to ${email} to confirm your email.`
      : `Enter the test code shown to confirm ${email}.`,
    status: 200,
  };
}
