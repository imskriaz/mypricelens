import { db } from "./db";

export async function notifyPriceChange(input: { productId: string; productSlug: string; productName: string; shopName: string; from: number; to: number; fromInStock: boolean; inStock: boolean; countrySlug: string; currencySymbol: string }): Promise<number> {
  if (!input.fromInStock || !input.inStock || input.from <= 0 || input.to <= 0 || input.from === input.to) return 0;
  const pct = Math.abs((input.to - input.from) / input.from * 100);
  if (pct < 2) return 0;
  const watchers = await db.favorite.findMany({ where: { productId: input.productId }, select: { userId: true } });
  if (!watchers.length) return 0;
  const direction = input.to < input.from ? "dropped" : "rose";
  await db.notification.createMany({ data: watchers.map((watcher) => ({ userId: watcher.userId, type: "PRICE_MOVE", title: `${input.productName} ${direction} ${pct.toFixed(1)}% at ${input.shopName}`, body: `${input.productName}: ${input.currencySymbol}${input.from} → ${input.currencySymbol}${input.to}`, link: `/${input.countrySlug}/marketplace/products/${input.productSlug}`, productId: input.productId })) });
  return watchers.length;
}

export async function notifyTargetHit(_input: { productId: string; productSlug: string; productName: string; shopName: string; price: number; inStock: boolean; countrySlug: string; currencySymbol: string }): Promise<number> {
  // Target notifications remain a central outbox concern; the importer only
  // records the durable price-change event and never sends email directly.
  return 0;
}

export async function notifyWeeklyDigest(_input: { countryId: string; countrySlug: string; currencySymbol: string }): Promise<number> {
  return 0;
}
