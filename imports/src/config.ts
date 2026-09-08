import { db } from "./db";

export type ImportRuntimeConfig = Record<string, string | number | boolean>;

export const DEFAULT_ARTICLE_FEEDS = [
  { country: "bd", name: "Bangladesh market news", url: "https://news.google.com/rss/search?q=Bangladesh+food+prices+market&hl=en-BD&gl=BD&ceid=BD:en" },
  { country: "in", name: "India market news", url: "https://news.google.com/rss/search?q=India+food+prices+market&hl=en-IN&gl=IN&ceid=IN:en" },
  { country: "pk", name: "Pakistan market news", url: "https://news.google.com/rss/search?q=Pakistan+food+prices+market&hl=en-PK&gl=PK&ceid=PK:en" },
] as const;

const DEFAULTS: ImportRuntimeConfig = {
  "sync.adapterMode": "live",
  "sync.liveFetchTimeoutMs": 8_000,
  "sync.priceTolerancePct": 25,
  "sync.imageValidationEnabled": true,
  "sync.imageCheckPerRun": 8,
  "articles.autoHarvestEnabled": true,
  "articles.feedSources": JSON.stringify(DEFAULT_ARTICLE_FEEDS),
};

export async function getSiteConfig(): Promise<ImportRuntimeConfig> {
  const result = { ...DEFAULTS };
  const rows = await db.siteConfig.findMany({ where: { OR: [{ key: { startsWith: "sync." } }, { key: { startsWith: "articles." } }] } });
  for (const row of rows) {
    result[row.key] = row.type === "boolean" ? row.value === "true" : row.type === "number" ? Number(row.value) : row.value;
  }
  return result;
}
