import { randomUUID } from "node:crypto";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local", quiet: true });

const baseUrl = (process.env.AUDIT_BASE_URL ?? "http://127.0.0.1:3012").replace(/\/$/, "");
const auditId = randomUUID().replaceAll("-", "");
const email = `mobile-audit-${auditId}@example.com`;
const code = "482913";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function json<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { accept: "application/json", ...(init?.headers ?? {}) },
  });
  const body = (await response.json()) as T;
  return { status: response.status, body };
}

async function main() {
  const { db } = await import("../src/lib/db");
  const { hashLoginCode } = await import("../src/lib/auth");
  try {
    await db.loginCode.create({
      data: {
        email,
        code: hashLoginCode(code),
        purpose: "LOGIN",
        name: "Mobile API Audit",
        phone: "+8801700000000",
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });

    const anonymous = await json<{
      country?: { slug?: string };
      products?: unknown[];
      activity?: unknown[];
      community?: { people?: unknown[]; shops?: unknown[]; providers?: unknown[] };
      services?: unknown[];
      offers?: unknown[];
    }>("/api/mobile/discover?country=bd");
    assert(anonymous.status === 200, "Anonymous discovery request failed");
    assert(anonymous.body.country?.slug === "bd", "Discovery country contract is invalid");
    assert(Array.isArray(anonymous.body.products), "Discovery products are missing");
    assert(Array.isArray(anonymous.body.activity), "Discovery activity is missing");
    assert(Array.isArray(anonymous.body.community?.people), "Discovery people are missing");
    assert(Array.isArray(anonymous.body.community?.shops), "Discovery shops are missing");
    assert(Array.isArray(anonymous.body.community?.providers), "Discovery providers are missing");
    assert(Array.isArray(anonymous.body.services), "Discovery services are missing");
    assert(Array.isArray(anonymous.body.offers), "Discovery offers are missing");

    const verified = await json<{
      user?: { id?: string; email?: string };
      session?: { token?: string; expiresAt?: string };
    }>("/api/mobile/auth/otp/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, code }),
    });
    assert(verified.status === 200, "Mobile OTP verification failed");
    assert(verified.body.user?.email === email, "Mobile OTP returned the wrong user");
    const token = verified.body.session?.token;
    assert(typeof token === "string" && /^[a-f0-9]{64}$/.test(token), "Mobile session token contract is invalid");
    assert(!Number.isNaN(Date.parse(verified.body.session?.expiresAt ?? "")), "Mobile session expiry is invalid");
    const auth = { authorization: `Bearer ${token}` };

    const me = await json<{ user?: { email?: string } | null }>("/api/auth/me", { headers: auth });
    assert(me.status === 200 && me.body.user?.email === email, "Bearer authentication was not accepted");

    const [discovery, favorites, requests, orders, notifications] = await Promise.all([
      json<{ community?: { people?: { viewerFollows?: boolean }[] } }>("/api/mobile/discover?country=bd", { headers: auth }),
      json<{ signedIn?: boolean; items?: unknown[] }>("/api/favorites", { headers: auth }),
      json<{ signedIn?: boolean; requests?: unknown[] }>("/api/services?scope=requester", { headers: auth }),
      json<{ orders?: unknown[] }>("/api/exchange/order", { headers: auth }),
      json<{ signedIn?: boolean; items?: unknown[]; unread?: number }>("/api/notifications", { headers: auth }),
    ]);
    assert(discovery.status === 200, "Authenticated discovery request failed");
    assert(favorites.status === 200 && favorites.body.signedIn === true && Array.isArray(favorites.body.items), "Watchlist contract failed");
    assert(requests.status === 200 && requests.body.signedIn === true && Array.isArray(requests.body.requests), "Service-request contract failed");
    assert(orders.status === 200 && Array.isArray(orders.body.orders), "Exchange-order contract failed");
    assert(notifications.status === 200 && notifications.body.signedIn === true && Array.isArray(notifications.body.items), "Notification contract failed");

    const logout = await json<{ ok?: boolean }>("/api/auth/logout", { method: "POST", headers: auth });
    assert(logout.status === 200 && logout.body.ok === true, "Bearer logout failed");
    const expired = await json<{ user?: unknown }>("/api/auth/me", { headers: auth });
    assert(expired.status === 200 && expired.body.user == null, "Logged-out bearer token remained active");

    console.log("Mobile API audit passed: discovery, bearer OTP session, watchlist, service requests, orders, notifications, and logout.");
  } finally {
    await db.loginCode.deleteMany({ where: { email } });
    await db.user.deleteMany({ where: { email } });
    assert(await db.loginCode.count({ where: { email } }) === 0, "Mobile audit login-code cleanup failed");
    assert(await db.user.count({ where: { email } }) === 0, "Mobile audit user cleanup failed");
    await db.$disconnect();
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
