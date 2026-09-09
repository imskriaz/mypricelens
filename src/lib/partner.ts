// Partner API — role-scoped machine keys. The SAME generate/verify/apply
// pattern powers every role: shop owners push price updates for their shops,
// producers push supply offers, admins can trigger syncs. Keys are shown
// once at creation and stored hashed (sha256).
import { createHash, randomBytes } from "crypto";
import { db } from "./db";
import { enqueueImportJob } from "./import-queue";
import { getAccountRoles } from "./auth";

export const API_SCOPES = ["prices.push", "offers.push", "sync.trigger"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export function scopesForRoles(roles: string[]): ApiScope[] {
  const out: ApiScope[] = [];
  if (roles.includes("SHOP_OWNER") || roles.includes("ADMIN") || roles.includes("SUPER_ADMIN")) out.push("prices.push");
  if (roles.includes("PRODUCER")) out.push("offers.push");
  if (roles.includes("SHOP_OWNER") || roles.includes("PRODUCER")) out.push("sync.trigger");
  return out;
}

function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export async function createApiKey(
  userId: string,
  label: string,
  scopes: ApiScope[]
): Promise<{ ok: true; key: string; id: string } | { ok: false; error: string }> {
  if (!label || label.length < 2) return { ok: false, error: "Give the key a label" };
  const clean = scopes.filter((s) => API_SCOPES.includes(s));
  if (!clean.length) return { ok: false, error: "Pick at least one scope" };
  const key = `pl_${randomBytes(24).toString("hex")}`;
  const row = await db.apiKey.create({
    data: {
      userId,
      label: label.slice(0, 60),
      keyPrefix: key.slice(0, 11),
      keyHash: hashKey(key),
      scopes: JSON.stringify(clean),
    },
  });
  return { ok: true, key, id: row.id };
}

export async function listApiKeys(userId: string) {
  const rows = await db.apiKey.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    keyPrefix: r.keyPrefix,
    scopes: JSON.parse(r.scopes) as ApiScope[],
    lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
    revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function revokeApiKey(userId: string, id: string) {
  const row = await db.apiKey.findFirst({ where: { id, userId } });
  if (!row || row.revokedAt) return { ok: false as const, error: "Key not found" };
  await db.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
  return { ok: true as const };
}

export async function verifyApiKey(
  key: string,
  scope: ApiScope
): Promise<{ ok: true; userId: string; name: string; roles: string[] } | { ok: false; error: string; status: number }> {
  if (!key?.startsWith("pl_")) return { ok: false, error: "Malformed key", status: 401 };
  const row = await db.apiKey.findUnique({ where: { keyHash: hashKey(key) } });
  if (!row || row.revokedAt) return { ok: false, error: "Unknown or revoked key", status: 401 };
  const scopes = JSON.parse(row.scopes) as ApiScope[];
  if (!scopes.includes(scope)) return { ok: false, error: `Key lacks the "${scope}" scope`, status: 403 };
  await db.apiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  const user = await db.user.findUnique({ where: { id: row.userId } });
  if (!user || !user.active) return { ok: false, error: "Owner inactive", status: 401 };
  return {
    ok: true,
    userId: user.id,
    name: user.name,
    roles: await getAccountRoles(user.id, user.role, user.roles),
  };
}

// ---- price push (shop owners + admins) ------------------------------------
export type PricePushItem = { slug?: string; matchKey?: string; price: number; inStock?: boolean; imageUrl?: string };

export async function pushShopPrices(
  userId: string,
  shopKey: string,
  items: PricePushItem[]
): Promise<{ ok: true; updated: number; created: number; errors: string[]; queued: true; jobId: string } | { ok: false; error: string; status: number }> {
  const user = await db.user.findUnique({ where: { id: userId } });
  const roles = JSON.parse(user?.roles ?? '["USER"]') as string[];
  const shop = await db.shop.findUnique({ where: { key: shopKey } });
  if (!shop) return { ok: false, error: "Unknown shop", status: 404 };
  if (!roles.includes("ADMIN") && !roles.includes("SUPER_ADMIN") && shop.ownerId !== userId) return { ok: false, error: "You do not own this shop", status: 403 };
  if (!Array.isArray(items) || !items.length) return { ok: false, error: "Empty items array", status: 400 };
  const sanitized = items.slice(0, 500).map((item) => ({
    slug: typeof item.slug === "string" ? item.slug.trim().slice(0, 180) : undefined,
    matchKey: typeof item.matchKey === "string" ? item.matchKey.trim().slice(0, 240) : undefined,
    price: Number(item.price),
    inStock: item.inStock == null ? undefined : Boolean(item.inStock),
    imageUrl: typeof item.imageUrl === "string" ? item.imageUrl.trim().slice(0, 2_000) : undefined,
  }));
  const invalid = sanitized.findIndex((item) =>
    (!item.slug && !item.matchKey) || !Number.isFinite(item.price) || item.price <= 0 || item.price > 10_000_000,
  );
  if (invalid >= 0) return { ok: false, error: `Invalid item at index ${invalid}; provide slug or matchKey and a finite positive price`, status: 400 };
  if (Buffer.byteLength(JSON.stringify(sanitized)) > 500_000) return { ok: false, error: "Price payload is too large", status: 413 };
  const { job } = await enqueueImportJob({ shopId: shop.id, trigger: "MANUAL", operation: "PARTNER_PRICE_PUSH", payload: { userId, shopKey, items: sanitized } });
  return { ok: true, updated: 0, created: 0, errors: [], queued: true, jobId: job.id };
}
