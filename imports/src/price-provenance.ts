export const PUBLISHED_PRICE_SOURCES = ["SYNC", "API", "ARCHIVE", "MANUAL"] as const;

export function isPublishedPriceSource(source: string): boolean {
  return (PUBLISHED_PRICE_SOURCES as readonly string[]).includes(source);
}
