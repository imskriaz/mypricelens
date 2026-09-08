// Notification engine — price alerts for watched (favorited) products.
// Fired after each sync run when a listing's price changed materially.
// Channels: in-site bell (Notification) + email outbox (EmailLog).
import { db } from "./db";
import { publishedPriceCutoff, PUBLISHED_PRICE_SOURCES } from "./price-provenance";
import { sendEmail } from "./email";

const ALERT_MIN_PCT = 2.0; // only alert on moves >= 2%

async function bestAvailablePriceAt(productId: string, at: Date, notBefore?: Date): Promise<number | null> {
  const listings = await db.listing.findMany({
    where: { productId, status: "ACTIVE", shop: { status: "ACTIVE" } },
    select: { id: true },
  });
  if (!listings.length) return null;

  const records = await db.priceRecord.findMany({
    where: {
      listingId: { in: listings.map((listing) => listing.id) },
      source: { in: [...PUBLISHED_PRICE_SOURCES] },
      recordedAt: { lte: at, ...(notBefore ? { gte: notBefore } : {}) },
    },
    orderBy: { recordedAt: "desc" },
    select: { listingId: true, price: true, inStock: true },
  });

  // Select the latest state for each listing before checking availability.
  // Filtering inStock in SQL would incorrectly resurrect an older available
  // price after a newer out-of-stock observation.
  const seen = new Set<string>();
  let best: number | null = null;
  for (const record of records) {
    if (seen.has(record.listingId)) continue;
    seen.add(record.listingId);
    if (!record.inStock) continue;
    if (best == null || record.price < best) best = record.price;
  }
  return best;
}

export async function notifyPriceChange(input: {
  productId: string;
  productSlug: string;
  productName: string;
  shopName: string;
  from: number;
  to: number;
  fromInStock: boolean;
  inStock: boolean;
  countrySlug: string;
  currencySymbol: string;
}): Promise<number> {
  if (!input.fromInStock || !input.inStock || input.from <= 0 || input.to <= 0 || input.from === input.to) return 0;
  const pct = ((input.to - input.from) / input.from) * 100;
  if (Math.abs(pct) < ALERT_MIN_PCT) return 0;

  const watchers = await db.favorite.findMany({
    where: { productId: input.productId },
    select: { userId: true },
  });
  if (!watchers.length) return 0;

  const dropping = input.to < input.from;
  const title = `${input.productName} ${dropping ? "dropped" : "rose"} ${Math.abs(pct).toFixed(1)}% at ${input.shopName}`;
  const body = `${input.productName}: ${input.currencySymbol}${input.from} → ${input.currencySymbol}${input.to} (${dropping ? "−" : "+"}${Math.abs(pct).toFixed(1)}%). You watch this price.`;

  await db.notification.createMany({
    data: watchers.map((w) => ({
      userId: w.userId,
      type: "PRICE_MOVE",
      title,
      body,
      link: `/${input.countrySlug}/marketplace/products/${input.productSlug}`,
      productId: input.productId,
    })),
  });
  return watchers.length;
}

// ---------------------------------------------------------------------------
// Target-price alerts — the watcher asked to be told when the best price
// falls to (or below) their number. One bell notification + one email per
// threshold crossing; re-armed automatically when the price climbs back
// above target × 1.05.
// ---------------------------------------------------------------------------
export async function notifyTargetHit(input: {
  productId: string;
  productSlug: string;
  productName: string;
  shopName: string;
  price: number;
  inStock: boolean;
  countrySlug: string;
  currencySymbol: string;
}): Promise<number> {
  if (!input.inStock) return 0;
  const favs = await db.favorite.findMany({
    where: { productId: input.productId, targetPrice: { not: null } },
    include: { user: { select: { email: true } } },
  });
  if (!favs.length) return 0;

  let notified = 0;
  for (const fav of favs) {
    const target = fav.targetPrice!;
    if (input.price <= target) {
      // crossing (not yet notified) → alert once
      if (!fav.lastTargetNotifiedAt) {
        const title = `🎯 ${input.productName} hit your target ${input.currencySymbol}${target}`;
        const body = `Best price is now ${input.currencySymbol}${input.price} at ${input.shopName} — at or below the ${input.currencySymbol}${target} you asked for. Link: /${input.countrySlug}/marketplace/products/${input.productSlug}`;
        await db.notification.create({
          data: {
            userId: fav.userId,
            type: "PRICE_MOVE",
            title,
            body,
            link: `/${input.countrySlug}/marketplace/products/${input.productSlug}`,
            productId: input.productId,
          },
        });
        await sendEmail({
          to: fav.user.email,
          subject: title,
          body,
          kind: "TARGET",
          relatedId: input.productId,
        });
        await db.favorite.update({
          where: { id: fav.id },
          data: { lastTargetNotifiedAt: new Date() },
        });
        notified += 1;
      }
    } else if (input.price > target * 1.05 && fav.lastTargetNotifiedAt) {
      // price climbed back above the threshold — re-arm the alert
      await db.favorite.update({
        where: { id: fav.id },
        data: { lastTargetNotifiedAt: null },
      });
    }
  }
  return notified;
}

// ---------------------------------------------------------------------------
// Weekly price digest — one notification + email per watcher summarizing how
// THEIR watched products moved this week. Sent at most once per 6 days per
// country (guarded via the email outbox).
// ---------------------------------------------------------------------------
export async function notifyWeeklyDigest(input: {
  countryId: string;
  countrySlug: string;
  currencySymbol: string;
}): Promise<number> {
  const recent = await db.emailLog.findFirst({
    where: { kind: "DIGEST", relatedId: input.countryId, createdAt: { gte: new Date(Date.now() - 6 * 864e5) } },
    select: { id: true },
  });
  if (recent) return 0; // already sent this week

  // every (product, watcher) pair with 7-day movement
  const watchers = await db.favorite.findMany({
    include: {
      user: { select: { id: true, email: true } },
      product: { select: { id: true, slug: true, name: true, countryId: true } },
    },
  });
  const pairs = watchers.filter((w) => w.product.countryId === input.countryId);
  if (!pairs.length) return 0;

  // best price now vs 7 days ago per watched product
  const byUser = new Map<string, { email: string; items: { name: string; slug: string; from: number | null; to: number | null }[] }>();
  for (const w of pairs) {
    const now = new Date();
    const comparisonAt = new Date(now.getTime() - 6 * 864e5);
    const latest = await bestAvailablePriceAt(w.productId, now, publishedPriceCutoff());
    const weekAgo = await bestAvailablePriceAt(w.productId, comparisonAt);
    if (latest == null || latest === weekAgo) continue;
    const cur = byUser.get(w.userId) ?? { email: w.user.email, items: [] };
    cur.items.push({ name: w.product.name, slug: w.product.slug, from: weekAgo, to: latest });
    byUser.set(w.userId, cur);
  }

  let sent = 0;
  for (const [userId, { email, items }] of byUser) {
    if (!items.length) continue;
    const lines = items
      .slice(0, 8)
      .map((it) => `• ${it.name}: ${it.from != null ? `${input.currencySymbol}${it.from} → ` : ""}${input.currencySymbol}${it.to}`)
      .join("\n");
    const title = `Weekly watchlist digest — ${items.length} price${items.length === 1 ? "" : "s"} moved`;
    const body = `Your watched prices this week:\n${lines}\n\nSee full history on your watchlist pages.`;
    await db.notification.create({
      data: {
        userId,
        type: "SYSTEM",
        title,
        body,
        link: `/${input.countrySlug}/marketplace/products`,
      },
    });
    await sendEmail({ to: email, subject: title, body, kind: "DIGEST", relatedId: input.countryId });
    sent += 1;
  }
  return sent;
}

export async function listNotifications(userId: string) {
  const rows = await db.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return {
    items: rows.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      readAt: n.readAt ? n.readAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
    })),
    unread: rows.filter((n) => !n.readAt).length,
  };
}
