import { db } from "./db";
import { withImportLease, type ImportLease } from "./lease";

export type PricePushItem = { slug?: string; matchKey?: string; price: number; inStock?: boolean; imageUrl?: string };

export async function applyQueuedShopPrices(userId: string, shopKey: string, items: PricePushItem[], lease?: ImportLease): Promise<{ ok: true; updated: number; created: number; errors: string[] } | { ok: false; error: string }> {
  const user = await db.user.findUnique({ where: { id: userId } });
  const roles = JSON.parse(user?.roles ?? "[\"USER\"]") as string[];
  const shop = await db.shop.findUnique({ where: { key: shopKey } });
  if (!shop) return { ok: false, error: "Unknown shop" };
  if (!roles.includes("ADMIN") && !roles.includes("SUPER_ADMIN") && shop.ownerId !== userId) return { ok: false, error: "You do not own this shop" };
  if (!Array.isArray(items) || !items.length) return { ok: false, error: "Empty items array" };
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  let updated = 0; let created = 0; const errors: string[] = [];
  for (const item of items.slice(0, 500)) {
    const price = Number(item.price); const key = item.matchKey ?? item.slug;
    if (!Number.isFinite(price) || !(price > 0) || price > 10_000_000) { errors.push(`invalid price for ${key ?? "unknown"}`); continue; }
    if (!key) { errors.push("missing slug/matchKey"); continue; }
    const listing = await db.listing.findUnique({ where: { shopId_matchKey: { shopId: shop.id, matchKey: key } } });
    if (listing) {
      await withImportLease(lease, async (tx) => {
        const inStock = item.inStock ?? true;
        if (inStock) {
          await tx.priceRecord.upsert({ where: { listingId_recordedAt: { listingId: listing.id, recordedAt: today } }, create: { listingId: listing.id, price, inStock: true, recordedAt: today, source: "API" }, update: { price, inStock: true, source: "API" } });
        } else {
          await tx.priceRecord.deleteMany({ where: { listingId: listing.id, recordedAt: today, source: "API" } });
        }
        await tx.listing.update({ where: { id: listing.id }, data: { lastSeenAt: new Date(), inStock, imageUrl: item.imageUrl && /^https?:\/\//.test(item.imageUrl) ? item.imageUrl : undefined } });
      });
      updated++;
    } else {
      const product = await db.product.findFirst({ where: { countryId: shop.countryId, matchKey: key, status: "ACTIVE" } });
      if (!product) { errors.push(`no product matches "${key}"`); continue; }
      await withImportLease(lease, async (tx) => {
        const inStock = item.inStock ?? true;
        // Upsert the listing so two distinct partner payloads arriving at the
        // same time cannot race on the shop/matchKey unique constraint.
        const newListing = await tx.listing.upsert({
          where: { shopId_matchKey: { shopId: shop.id, matchKey: key } },
          create: { productId: product.id, shopId: shop.id, matchKey: key, shopProductName: product.name, url: shop.website, imageUrl: item.imageUrl && /^https?:\/\//.test(item.imageUrl) ? item.imageUrl : null, inStock, status: "ACTIVE" },
          update: { productId: product.id, inStock, status: "ACTIVE", ...(item.imageUrl && /^https?:\/\//.test(item.imageUrl) ? { imageUrl: item.imageUrl } : {}) },
        });
        if (inStock) {
          await tx.priceRecord.upsert({
            where: { listingId_recordedAt: { listingId: newListing.id, recordedAt: today } },
            create: { listingId: newListing.id, price, inStock: true, recordedAt: today, source: "API" },
            update: { price, inStock: true, source: "API" },
          });
        }
      });
      created++;
    }
  }
  await db.shop.update({ where: { id: shop.id }, data: { lastSyncAt: new Date(), lastSyncStatus: errors.length ? "PARTIAL" : "SUCCESS", lastSyncMessage: `API push by ${user?.name ?? "partner"} — ${updated} updated, ${created} new` } }).catch(() => {});
  return { ok: true, updated, created, errors };
}
