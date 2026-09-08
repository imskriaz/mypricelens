/**
 * Price sources that are allowed to power customer-facing current-price
 * claims. Seed fixtures and administrator simulations remain queryable for
 * audits, but they never participate in marketplace prices or alerts.
 */
export const PUBLISHED_PRICE_SOURCES = ["SYNC", "API", "ARCHIVE", "MANUAL"] as const;

export function isPublishedPriceSource(source: string): boolean {
  return (PUBLISHED_PRICE_SOURCES as readonly string[]).includes(source);
}

/**
 * The largest supported provider interval is seven days. One extra day keeps
 * an otherwise healthy weekly source current across scheduling jitter while
 * preventing old snapshots from being presented as today's price.
 */
export const PUBLISHED_PRICE_MAX_AGE_DAYS = 8;

export function publishedPriceCutoff(now = Date.now()): Date {
  return new Date(now - PUBLISHED_PRICE_MAX_AGE_DAYS * 86_400_000);
}

export function isPublishedPriceFresh(value: Date | string, now = Date.now()): boolean {
  const timestamp = value instanceof Date
    ? value.getTime()
    : new Date(value.includes("T") ? value : `${value}T23:59:59.999Z`).getTime();
  return Number.isFinite(timestamp) && timestamp >= publishedPriceCutoff(now).getTime();
}
