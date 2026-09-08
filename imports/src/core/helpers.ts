import { createHash } from "node:crypto";
import { fetchPublicDocument } from "../scraper";
import { slugify } from "../matching";
import type { HarvestedItem, KnownListingTarget } from "./types";

const SITEMAP_CACHE_MS = 12 * 60 * 60_000;
const sitemapCache = new Map<string, { expiresAt: number; urls: string[] }>();

export function parseAdapterConfig(raw: string | null): Record<string, unknown> {
  try {
    const value = raw ? JSON.parse(raw) : {};
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function parsePrice(value: unknown): number {
  const normalized = String(value ?? "").replace(/,/g, "").match(/[0-9]+(?:\.[0-9]+)?/)?.[0] ?? "";
  return Number(normalized);
}

export function inferUnit(value: string): string | undefined {
  const match = value.match(/(?:^|\s|\()([0-9]+(?:\.[0-9]+)?)\s*(kg|g|gm|ml|l|ltr|pcs?|pieces?)(?:\b|\))/i);
  return match ? `${match[1]} ${match[2]}` : undefined;
}

export function normalizeItem(item: Record<string, string>, fallbackUrl: string, matchKey?: string): HarvestedItem | null {
  const name = String(item.name ?? "").trim();
  const price = parsePrice(item.price);
  if (!name || !Number.isFinite(price) || price <= 0) return null;
  const resolve = (raw: string) => {
    try { return new URL(raw, fallbackUrl).toString(); } catch { return raw; }
  };
  const stockEvidence = String(item.inStock || item.availability || "").trim().toLowerCase();
  const explicitlyOut = /^(?:false|no|n|0|out[_ -]?of[_ -]?stock|unavailable|sold[_ -]?out|inactive)$/.test(stockEvidence) || /outofstock|out of stock|unavailable|sold out/i.test(stockEvidence);
  return {
    matchKey: matchKey ?? slugify(name),
    shopProductName: name,
    url: resolve(String(item.url || fallbackUrl)),
    price,
    inStock: !explicitlyOut,
    imageUrl: item.image ? resolve(item.image) : undefined,
    unit: item.unit || inferUnit(name),
    brand: item.brand || undefined,
    description: item.description || undefined,
    sku: item.sku || undefined,
    barcode: item.barcode || undefined,
    category: item.category || undefined,
    availabilityEvidence: item.availability || undefined,
    rawMeta: Object.fromEntries(Object.entries(item).filter(([key]) => !["name", "price", "unit", "brand", "url", "availability", "inStock", "image"].includes(key)).slice(0, 24)),
  };
}

export function hashItems(items: HarvestedItem[]): string {
  const stable = items
    .map(({ matchKey, price, inStock, url }) => ({ matchKey, price, inStock, url }))
    .sort((a, b) => a.matchKey.localeCompare(b.matchKey));
  return createHash("sha256").update(JSON.stringify(stable)).digest("hex");
}

export async function sitemapUrls(url: string, timeoutMs?: number): Promise<string[]> {
  const cached = sitemapCache.get(url);
  if (cached && cached.expiresAt > Date.now()) return cached.urls;
  const document = await fetchPublicDocument(url, timeoutMs);
  const direct = [...document.text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)]
    .map((match) => match[1].replaceAll("&amp;", "&"))
    .filter((value) => /^https?:\/\//i.test(value));
  const nested = direct.filter((value) => /sitemap[^/]*\.xml(?:\.gz)?(?:$|\?)/i.test(value));
  const urls = nested.length
    ? (await mapConcurrent(nested, 4, async (child) => sitemapUrls(child, timeoutMs))).flat()
    : direct;
  sitemapCache.set(url, { expiresAt: Date.now() + SITEMAP_CACHE_MS, urls });
  return urls;
}

export async function directSitemapUrls(url: string, timeoutMs?: number): Promise<string[]> {
  const document = await fetchPublicDocument(url, timeoutMs);
  return [...document.text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)]
    .map((match) => match[1].replaceAll("&amp;", "&"))
    .filter((value) => /^https?:\/\//i.test(value));
}

export function tokens(value: string): string[] {
  const normalized = value
    .toLowerCase()
    .replace(/lit(?:re|er)?s?|ltr/g, " l ")
    .replace(/kilograms?|kgs?/g, " kg ")
    .replace(/grams?|gms?/g, " g ")
    .replace(/pieces?|pcs?/g, " pcs ")
    .replace(/[^a-z0-9]+/g, " ");
  return [...new Set(normalized.split(/\s+/).filter((token) => token && (token.length > 1 || /^(?:\d+|g|l)$/.test(token)) && !["the", "and", "with"].includes(token)))];
}

export function normalizedUnit(value: string | undefined): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/lit(?:re|er)?s?|ltr/g, "l")
    .replace(/kilograms?|kgs?/g, "kg")
    .replace(/grams?|gms?/g, "g")
    .replace(/pieces?|pcs?/g, "pcs")
    .replace(/\s+/g, "")
    .trim();
}

export function unitsCompatible(expected: string, observed: string | undefined): boolean {
  const left = normalizedUnit(expected);
  const right = normalizedUnit(observed);
  return !left || !right || left === right;
}

function matchScore(target: KnownListingTarget, name: string, unit?: string): number {
  if (!unitsCompatible(target.unit, unit ?? inferUnit(name))) return -Infinity;
  const wanted = tokens(`${target.slug} ${target.name}`);
  const offered = new Set(tokens(name));
  const anchor = tokens(target.name).find((token) => token.length >= 4 && !["fresh", "local", "premium", "regular", "refined", "deshi", "imported"].includes(token));
  if (anchor && !offered.has(anchor)) return -Infinity;
  let score = 0;
  for (const token of wanted) if (offered.has(token)) score += Math.min(7, token.length);
  const important = wanted.filter((token) => token.length >= 4);
  if (important.length > 1 && important.every((token) => offered.has(token))) score += 5;
  return score;
}

export function bindItemsToTargets(items: HarvestedItem[], targets: KnownListingTarget[]): HarvestedItem[] {
  const used = new Set<string>();
  const bound: HarvestedItem[] = [];
  for (const item of items) {
    const ranked = targets
      .filter((target) => !used.has(target.matchKey))
      .map((target) => ({ target, score: matchScore(target, item.shopProductName, item.unit) }))
      .filter((entry) => entry.score >= 6)
      .sort((a, b) => b.score - a.score);
    const selected = ranked[0]?.target;
    if (!selected) continue;
    used.add(selected.matchKey);
    bound.push({ ...item, matchKey: selected.matchKey });
  }
  return bound;
}

export function bindInventoryItems(items: HarvestedItem[], targets: KnownListingTarget[], maximum: number): HarvestedItem[] {
  const bound = bindItemsToTargets(items, targets);
  const boundUrls = new Set(bound.map((item) => item.url).filter(Boolean));
  const discoveries = items.filter((item) => !boundUrls.has(item.url));
  return [...bound, ...discoveries].slice(0, Math.max(1, maximum));
}

export function bindUrlCandidates(
  candidates: { name: string; url: string; unit?: string }[],
  targets: KnownListingTarget[],
): { target: KnownListingTarget; url: string }[] {
  const usedTargets = new Set<string>();
  return candidates.flatMap((candidate) => {
    const selected = targets
      .filter((target) => !usedTargets.has(target.matchKey))
      .map((target) => ({ target, score: matchScore(target, candidate.name, candidate.unit) }))
      .filter((entry) => entry.score >= 6)
      .sort((a, b) => b.score - a.score)[0]?.target;
    if (!selected) return [];
    usedTargets.add(selected.matchKey);
    return [{ target: selected, url: candidate.url }];
  });
}

export function selectTargetUrls(target: KnownListingTarget, urls: string[], providerHosts: string[]): string[] {
  const exact: string[] = [];
  for (const targetUrl of [target.url, ...target.sources.filter((source) => source.kind === "DETAIL_PAGE").sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary)).map((source) => source.url)]) {
    if (!targetUrl) continue;
    try {
      const known = new URL(targetUrl);
      if (providerHosts.includes(known.hostname) && known.pathname !== "/" && urls.includes(known.toString())) exact.push(known.toString());
    } catch { /* stale listing URL; rediscover below */ }
  }
  const wanted = tokens(`${target.slug} ${target.name} ${target.unit}`);
  const important = wanted.filter((token) => !/^\d+$/.test(token) && !["kg", "pcs"].includes(token));
  const ranked: { url: string; score: number }[] = [];
  for (const url of urls) {
    let pathname: string;
    try { pathname = decodeURIComponent(new URL(url).pathname); } catch { continue; }
    const offered = new Set(tokens(pathname));
    if (important.length && !important.some((token) => offered.has(token))) continue;
    let score = 0;
    for (const token of wanted) {
      if (offered.has(token)) score += /^\d+$/.test(token) || ["kg", "pcs"].includes(token) ? 2 : Math.min(7, token.length);
    }
    score -= Math.max(0, offered.size - wanted.length) * 0.2;
    if (important.length > 1 && important.every((token) => offered.has(token))) score += 5;
    if (score >= 6) ranked.push({ url, score });
  }
  ranked.sort((a, b) => b.score - a.score || a.url.localeCompare(b.url));
  return [...new Set([...exact, ...ranked.slice(0, 5).map((entry) => entry.url)])];
}

export async function mapConcurrent<T, R>(values: T[], concurrency: number, work: (value: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(values.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (cursor < values.length) {
      const index = cursor++;
      results[index] = await work(values[index]);
    }
  });
  await Promise.all(workers);
  return results;
}
