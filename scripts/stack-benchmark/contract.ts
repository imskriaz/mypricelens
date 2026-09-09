export const PUBLISHED_PRICE_SOURCES = ["SYNC", "API", "ARCHIVE", "MANUAL"] as const;

export type ProductCard = {
  id: string;
  slug: string;
  name: string;
  unit: string;
  categorySlug: string;
  categoryName: string;
  bestPrice: number | null;
  bestShopName: string | null;
  providerCount: number;
};

export type BenchmarkRequest = {
  countrySlug: string;
  limit: number;
  offset: number;
  cutoff: Date;
};

export type QueryResult = {
  cards: ProductCard[];
  catalogRows: number;
};

export type Lane = "prisma-orm" | "prisma-sql" | "pg" | "pg-ejs";

function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&#34;")
    .replaceAll("'", "&#39;");
}

export function renderNative(countrySlug: string, cards: ProductCard[]): string {
  let html = `<main><h1>${escapeHtml(countrySlug)} marketplace</h1><ol>`;
  for (const card of cards) {
    const price = card.bestPrice == null
      ? "No current provider price"
      : `${card.bestPrice} at ${card.bestShopName ?? "Unknown provider"}`;
    html += `<li data-slug="${escapeHtml(card.slug)}"><article><h2>${escapeHtml(card.name)}</h2>`;
    html += `<p>${escapeHtml(card.categoryName)} · ${escapeHtml(card.unit)}</p>`;
    html += `<p>${escapeHtml(price)}</p><p>${card.providerCount} providers</p></article></li>`;
  }
  return `${html}</ol></main>`;
}

// Deliberately kept whitespace-free so byte parity can be asserted against the
// native renderer. EJS compiles this once per process, just as a production app
// would cache a template function.
export const EJS_TEMPLATE = [
  "<main><h1><%= countrySlug %> marketplace</h1><ol>",
  "<% cards.forEach(function(card){ const price = card.bestPrice == null ? 'No current provider price' : card.bestPrice + ' at ' + (card.bestShopName || 'Unknown provider'); %>",
  "<li data-slug=\"<%= card.slug %>\"><article><h2><%= card.name %></h2>",
  "<p><%= card.categoryName %> · <%= card.unit %></p>",
  "<p><%= price %></p><p><%= card.providerCount %> providers</p></article></li>",
  "<% }); %></ol></main>",
].join("");

export function normalizeCards(cards: ProductCard[]): ProductCard[] {
  return cards.map((card) => ({
    id: String(card.id),
    slug: String(card.slug),
    name: String(card.name),
    unit: String(card.unit),
    categorySlug: String(card.categorySlug),
    categoryName: String(card.categoryName),
    bestPrice: card.bestPrice == null ? null : Number(card.bestPrice),
    bestShopName: card.bestShopName == null ? null : String(card.bestShopName),
    providerCount: Number(card.providerCount),
  }));
}

