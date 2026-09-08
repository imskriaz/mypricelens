import { db } from "./db";

export type MetaEntry = { categoryId: string; categoryName: string; units: string[]; brands: string[]; keywords: string[]; aliases: string[] };
const array = (raw: string): string[] => { try { const value = JSON.parse(raw); return Array.isArray(value) ? value.map(String) : []; } catch { return []; } };

export async function loadMetaMap(countryId: string): Promise<MetaEntry[]> {
  const rows = await db.category.findMany({ where: { countryId, status: "ACTIVE" }, include: { meta: true } });
  return rows.filter((row) => row.meta).map((row) => ({ categoryId: row.id, categoryName: row.name, units: array(row.meta!.units), brands: array(row.meta!.brands), keywords: array(row.meta!.keywords), aliases: array(row.meta!.aliases) }));
}

export function classifyIncoming(nameValue: string, entries: MetaEntry[]) {
  const name = nameValue.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ");
  let best: { categoryId: string; categoryName: string; score: number; unit: string | null; brand: string | null } | null = null;
  for (const entry of entries) {
    let score = 0;
    for (const alias of entry.aliases) if (alias && name.includes(alias.toLowerCase())) score += 3;
    for (const keyword of entry.keywords) if (keyword && name.includes(keyword.toLowerCase())) score += 2;
    const brand = entry.brands.find((value) => name.includes(value.toLowerCase())) ?? null;
    if (brand) score += 1;
    if (score > (best?.score ?? 0)) best = { categoryId: entry.categoryId, categoryName: entry.categoryName, score, unit: entry.units[0] ?? null, brand };
  }
  return best;
}
