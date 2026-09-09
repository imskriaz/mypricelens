import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";
import { db } from "./db";
import { DEFAULT_ARTICLE_FEEDS, getSiteConfig } from "./config";
import { fetchPublicDocument } from "./scraper";
import { withImportLease, type ImportLease } from "./lease";

const MAX_FEED_BYTES = 2_000_000;
const MAX_ARTICLES_PER_FEED = 50;
const MAX_TITLE_CHARS = 240;
const MAX_SUMMARY_CHARS = 2_000;
const ARTICLE_FETCH_CONCURRENCY = 3;

export type ArticleFeedDefinition = {
  country: string;
  name: string;
  url: string;
  homepageUrl?: string;
  intervalHours?: number;
};

export type ParsedArticle = {
  title: string;
  summary: string | null;
  url: string;
  imageUrl: string | null;
  author: string | null;
  publisherName: string | null;
  publisherUrl: string | null;
  publishedAt: Date;
  contentHash: string;
};

export type ArticleHarvestResult = {
  enabled: boolean;
  sources: number;
  fetched: number;
  articles: number;
  failed: number;
  errors: string[];
};

function clean(value: string | undefined | null, max = MAX_SUMMARY_CHARS): string | null {
  const text = value ? cheerio.load(value).text().replace(/\s+/g, " ").trim() : "";
  return text ? text.slice(0, max) : null;
}

function httpUrl(value: string | undefined | null, baseUrl?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim(), baseUrl);
    return /^https?:$/.test(url.protocol) ? url.toString() : null;
  } catch { return null; }
}

function firstText(node: cheerio.Cheerio<AnyNode>, selectors: string[]): string | null {
  for (const selector of selectors) {
    const value = node.find(selector).first().text().trim();
    if (value) return value;
  }
  return null;
}

function firstAttr(node: cheerio.Cheerio<AnyNode>, selectors: string[], attribute: string): string | null {
  for (const selector of selectors) {
    const value = node.find(selector).first().attr(attribute)?.trim();
    if (value) return value;
  }
  return null;
}

function firstLink(node: cheerio.Cheerio<AnyNode>, baseUrl: string): string | null {
  const atom = firstAttr(node, ["link[rel='alternate']", "link[href]"], "href");
  const text = atom ?? firstText(node, ["link"]);
  return httpUrl(text, baseUrl);
}

function firstImage(node: cheerio.Cheerio<AnyNode>, baseUrl: string): string | null {
  const raw = firstAttr(node, ["media\\:content", "media\\:thumbnail", "enclosure[type^='image']", "enclosure"], "url")
    ?? firstAttr(node, ["image"], "href")
    ?? firstText(node, ["image"]);
  return httpUrl(raw, baseUrl);
}

function hashArticle(article: Omit<ParsedArticle, "contentHash">): string {
  return createHash("sha256").update(JSON.stringify({ title: article.title, summary: article.summary, url: article.url, imageUrl: article.imageUrl, author: article.author, publisherName: article.publisherName, publishedAt: article.publishedAt.toISOString() })).digest("hex");
}

/** Parse bounded RSS 2.0 or Atom XML. This pure function is intentionally
 * exported so parser behavior can be verified without network access. */
export function parseArticleFeed(xml: string, baseUrl: string, now = new Date()): ParsedArticle[] {
  if (xml.length > MAX_FEED_BYTES) throw new Error("Article feed is larger than the 2 MB scrape limit");
  const $ = cheerio.load(xml, { xmlMode: true });
  const output: ParsedArticle[] = [];
  $("item, entry").slice(0, MAX_ARTICLES_PER_FEED).each((_, rawNode) => {
    const node = $(rawNode);
    const title = clean(firstText(node, ["title"]), MAX_TITLE_CHARS);
    const url = firstLink(node, baseUrl) ?? httpUrl(firstText(node, ["guid", "id"]), baseUrl);
    if (!title || !url) return;
    const dateValue = firstText(node, ["pubDate", "published", "updated", "dc\\:date"]);
    const parsedDate = dateValue ? new Date(dateValue) : now;
    const publishedAt = Number.isNaN(parsedDate.getTime()) ? now : parsedDate;
    const article = {
      title,
      summary: clean(firstText(node, ["description", "summary", "content\\:encoded"])),
      url,
      imageUrl: firstImage(node, baseUrl),
      author: clean(firstText(node, ["author", "dc\\:creator", "creator"]), 160),
      publisherName: clean(firstText(node, ["source"]), 180),
      publisherUrl: httpUrl(firstAttr(node, ["source"], "url") ?? undefined, baseUrl),
      publishedAt,
    } satisfies Omit<ParsedArticle, "contentHash">;
    output.push({ ...article, contentHash: hashArticle(article) });
  });
  return output;
}

export function parseArticleFeedDefinitions(value: unknown): ArticleFeedDefinition[] {
  let parsed: unknown;
  try { parsed = JSON.parse(String(value ?? "")); } catch { parsed = null; }
  if (!Array.isArray(parsed)) return DEFAULT_ARTICLE_FEEDS.map((item) => ({ ...item }));
  return parsed.flatMap((raw): ArticleFeedDefinition[] => {
    if (!raw || typeof raw !== "object") return [];
    const value = raw as Record<string, unknown>;
    const country = String(value.country ?? "").trim().toLowerCase();
    const name = String(value.name ?? "").trim();
    const url = httpUrl(String(value.url ?? ""));
    if (!country || !name || !url) return [];
    const homepageUrl = httpUrl(String(value.homepageUrl ?? "")) ?? undefined;
    const interval = Number(value.intervalHours);
    return [{ country, name: name.slice(0, 160), url, homepageUrl, intervalHours: Number.isFinite(interval) ? Math.min(168, Math.max(1, Math.round(interval))) : 6 }];
  });
}

async function harvestSource(source: { id: string; feedUrl: string; intervalHours: number }, lease?: ImportLease) {
  try {
    const document = await fetchPublicDocument(source.feedUrl);
    const articles = parseArticleFeed(document.text, document.url);
    let written = 0;
    for (const article of articles) {
      await withImportLease(lease, (tx) => tx.harvestedArticle.upsert({
        where: { url: article.url },
        create: { sourceId: source.id, ...article },
        update: { sourceId: source.id, title: article.title, summary: article.summary, imageUrl: article.imageUrl, author: article.author, publisherName: article.publisherName, publisherUrl: article.publisherUrl, publishedAt: article.publishedAt, fetchedAt: new Date(), contentHash: article.contentHash, status: "VISIBLE" },
      }));
      written += 1;
    }
    await withImportLease(lease, (tx) => tx.articleSource.update({ where: { id: source.id }, data: { lastFetchedAt: new Date(), lastStatus: "SUCCESS", lastError: null } }));
    return { articles: written, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Article feed failed";
    await withImportLease(lease, (tx) => tx.articleSource.update({ where: { id: source.id }, data: { lastFetchedAt: new Date(), lastStatus: "FAILED", lastError: message.slice(0, 1000) } }));
    return { articles: 0, error: message };
  }
}

async function mapConcurrent<T, R>(rows: T[], concurrency: number, task: (row: T) => Promise<R>): Promise<R[]> {
  const output = new Array<R>(rows.length);
  let cursor = 0;
  async function slot() {
    while (cursor < rows.length) {
      const index = cursor++;
      output[index] = await task(rows[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, slot));
  return output;
}

/** Synchronize configured feeds that are due. Every fetch is bounded and
 * failures are recorded on the source while existing articles stay visible. */
export async function runArticleHarvest(options: { force?: boolean; lease?: ImportLease } = {}): Promise<ArticleHarvestResult> {
  const config = await getSiteConfig();
  if (config["articles.autoHarvestEnabled"] !== true) return { enabled: false, sources: 0, fetched: 0, articles: 0, failed: 0, errors: [] };
  const definitions = parseArticleFeedDefinitions(config["articles.feedSources"]);
  if (!definitions.length) return { enabled: true, sources: 0, fetched: 0, articles: 0, failed: 0, errors: [] };
  const countries = await db.country.findMany({ where: { active: true, slug: { in: [...new Set(definitions.map((item) => item.country))] } }, select: { id: true, slug: true } });
  const countryIds = new Map(countries.map((country) => [country.slug, country.id]));
  const sources: { id: string; feedUrl: string; intervalHours: number; lastFetchedAt: Date | null }[] = [];
  for (const definition of definitions) {
    const countryId = countryIds.get(definition.country);
    if (!countryId) continue;
    sources.push(await withImportLease(options.lease, (tx) => tx.articleSource.upsert({
      where: { countryId_feedUrl: { countryId, feedUrl: definition.url } },
      create: { countryId, name: definition.name, feedUrl: definition.url, homepageUrl: definition.homepageUrl ?? null, intervalHours: definition.intervalHours ?? 6 },
      update: { name: definition.name, homepageUrl: definition.homepageUrl ?? null, intervalHours: definition.intervalHours ?? 6, active: true },
      select: { id: true, feedUrl: true, intervalHours: true, lastFetchedAt: true },
    })));
  }
  const due = sources.filter((source) => options.force || !source.lastFetchedAt || Date.now() - source.lastFetchedAt.getTime() >= source.intervalHours * 3_600_000);
  const settled = await mapConcurrent(due, ARTICLE_FETCH_CONCURRENCY, (source) => harvestSource(source, options.lease));
  const errors = settled.flatMap((result) => result.error ? [result.error] : []);
  return { enabled: true, sources: sources.length, fetched: due.length, articles: settled.reduce((sum, result) => sum + result.articles, 0), failed: errors.length, errors: errors.slice(0, 10) };
}
