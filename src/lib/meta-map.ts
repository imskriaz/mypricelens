// Subcategory-level product meta map.
//
// Each (leaf) category carries a CategoryMeta row: canonical units, known
// brands, matching keywords and aliases. The sync engine uses this map when a
// fetched product is genuinely NEW (no matchKey hit): the item's shop-side
// name is classified into the best-matching subcategory, its unit is
// normalized from the meta's unit norms, and a known brand is extracted.
// The same map powers the public directory's informative chips.
import { db } from "./db";
import { cache } from "./cache";

export type MetaEntry = {
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  isSub: boolean; // leaf is a subcategory (has a parent)
  units: string[];
  brands: string[];
  keywords: string[];
  aliases: string[];
  priceMin: number | null;
  priceMax: number | null;
};

function parseJsonArray(raw: string): string[] {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map((x) => String(x).toLowerCase()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function loadMetaMap(countryId: string): Promise<MetaEntry[]> {
  const revision = await db.siteConfig.findUnique({ where: { key: "runtime.importRevision" }, select: { value: true } }).then((row) => row?.value ?? "0");
  return cache(`metamap:${revision}:${countryId}`, async () => {
    const rows = await db.category.findMany({
      where: { countryId, status: "ACTIVE" },
      include: { meta: true },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return rows
      .filter((r) => r.meta)
      .map((r) => ({
        categoryId: r.id,
        categorySlug: r.slug,
        categoryName: r.name,
        isSub: !!r.parentId,
        units: parseJsonArray(r.meta!.units),
        brands: parseJsonArray(r.meta!.brands),
        keywords: parseJsonArray(r.meta!.keywords),
        aliases: parseJsonArray(r.meta!.aliases),
        priceMin: r.meta!.priceMin ?? null,
        priceMax: r.meta!.priceMax ?? null,
      }));
  });
}

export type Classification = {
  categoryId: string;
  categoryName: string;
  matchedOn: string;
  score: number;
  unit: string | null; // suggested canonical unit for a brand-new product
  brand: string | null; // brand found inside the shop-side product name
};

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

// Classify a fetched product name into a subcategory using the meta map.
// Scoring: alias hit +3 (strongest signal), keyword hit +2, brand hit +1.
// Price sanity range (when present) can veto an otherwise weak match.
export function classifyIncoming(shopProductName: string, meta: MetaEntry[]): Classification | null {
  const name = normalize(shopProductName);
  if (!name) return null;

  let best: Classification | null = null;
  for (const entry of meta) {
    let score = 0;
    let matchedOn = "";
    let brand: string | null = null;

    for (const alias of entry.aliases) {
      const a = normalize(alias);
      if (a && name.includes(a)) {
        score += 3;
        matchedOn = matchedOn || alias;
      }
    }
    for (const kw of entry.keywords) {
      const k = normalize(kw);
      if (k && name.includes(k)) {
        score += 2;
        matchedOn = matchedOn || kw;
      }
    }
    for (const b of entry.brands) {
      if (name.includes(b.toLowerCase())) {
        score += 1;
        brand = brand ?? b;
      }
    }
    if (score === 0) continue;

    // veto on absurd price? the caller doesn't know the price yet here —
    // priceMin/Max are used by the directory UI for context chips.
    if (!best || score > best.score) {
      best = {
        categoryId: entry.categoryId,
        categoryName: entry.categoryName,
        matchedOn,
        score,
        unit: entry.units[0] ?? null,
        brand,
      };
    }
  }
  return best;
}
