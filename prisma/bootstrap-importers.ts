/** Non-destructive registration of the real five-country importer targets. */
import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import { COUNTRY_IMPORTERS } from "../imports/src/definitions/site-registry";

loadEnv({ path: ".env.local", override: false });

const db = new PrismaClient();
const countries = [
  { slug: "bd", name: "Bangladesh", code: "BD", currency: "BDT", currencySymbol: "৳", flag: "🇧🇩", sortOrder: 1 },
  { slug: "in", name: "India", code: "IN", currency: "INR", currencySymbol: "₹", flag: "🇮🇳", sortOrder: 2 },
  { slug: "np", name: "Nepal", code: "NP", currency: "NPR", currencySymbol: "रू", flag: "🇳🇵", sortOrder: 3 },
  { slug: "pk", name: "Pakistan", code: "PK", currency: "PKR", currencySymbol: "₨", flag: "🇵🇰", sortOrder: 4 },
  { slug: "lk", name: "Sri Lanka", code: "LK", currency: "LKR", currencySymbol: "Rs", flag: "🇱🇰", sortOrder: 5 },
] as const;
const retiredKeys = ["dmart-ready-india", "starquik-india", "freshtohome-india", "kathmandu-organics-nepal", "thulo-nepal", "carrefour-pakistan", "grocerapp-pakistan", "bazaar-pakistan", "daraz-srilanka", "spar-srilanka"];
const bangladeshShops = [
  { key: "bd-daraz", slug: "daraz-mart", name: "Daraz Mart", tagline: "Daraz online market", website: "https://www.daraz.com.bd/dmart/", color: "#F57224", adapterKey: "daraz", interval: 12 },
  { key: "bd-shwapno", slug: "shwapno", name: "Shwapno", tagline: "Daily bazar online", website: "https://www.shwapno.com/", color: "#E4322B", adapterKey: "shwapno", interval: 24 },
  { key: "bd-chaldal", slug: "chaldal", name: "Chaldal", tagline: "Market essentials delivered in an hour", website: "https://chaldal.com/", color: "#6BAF3F", adapterKey: "chaldal", interval: 24 },
  { key: "bd-othoba", slug: "othoba", name: "Othoba", tagline: "PRAN-RFL group online shop", website: "https://othoba.com/food-grocery", color: "#9B5DE5", adapterKey: "othoba", interval: 24 },
  { key: "bd-meena", slug: "meena-bazar", name: "Meena Bazar", tagline: "Neighbourhood supermarket online", website: "https://meenabazaronline.com/", color: "#14B8A6", adapterKey: "meena", interval: 24 },
] as const;

async function main() {
  const countryIds = new Map<string, string>();
  for (const country of countries) {
    const row = await db.country.upsert({ where: { slug: country.slug }, create: { ...country, active: true, isDefault: country.slug === "bd" }, update: { ...country, active: true, ...(country.slug === "bd" ? { isDefault: true } : {}) } });
    countryIds.set(country.slug, row.id);
  }
  await db.categoryIdentity.upsert({ where: { slug: "uncategorized" }, create: { slug: "uncategorized", name: "Other market item", emoji: "📦", sortOrder: 99 }, update: { name: "Other market item", emoji: "📦" } });
  const identityRows = await db.categoryIdentity.findMany({ orderBy: { sortOrder: "asc" } });
  for (const countryId of countryIds.values()) {
    for (const identity of identityRows) {
      const category = await db.category.upsert({ where: { countryId_canonicalCategoryId: { countryId, canonicalCategoryId: identity.id } }, create: { countryId, canonicalCategoryId: identity.id, slug: identity.slug, name: identity.name, emoji: identity.emoji, sortOrder: identity.sortOrder, origin: "STANDARD", status: "ACTIVE", meta: { create: {} } }, update: { slug: identity.slug, name: identity.name, emoji: identity.emoji, status: "ACTIVE" }, include: { meta: true } });
      if (!category.meta) await db.categoryMeta.create({ data: { categoryId: category.id } });
    }
  }
  const specialized = [
    ["chaldal", "chaldal", "2026-09-07.2", { hosts: ["chaldal.com"], discovery: "sitemap-category-pages", discoveryUrl: "https://chaldal.com/sitemap.xml", browserFallback: false, detailMapping: { itemSelector: "article.productDetails", selectors: { name: "[itemprop=name]", price: "[itemprop=price]@content", unit: ".nameAndSubtext span", url: "[itemprop=url]@href", availability: "[itemprop=availability]@href", image: "[itemprop=image]@src" } }, categoryMapping: { itemSelector: ".productV2Catalog", selectors: { name: ".nameTextWithEllipsis", price: ".price span", unit: ".subText > span", image: "img@src" } } }],
    ["daraz", "daraz", "2026-09-07.1", { hosts: ["daraz.com.bd"], discovery: "embedded-json", catalogUrl: "https://www.daraz.com.bd/dmart/", browserFallback: true }],
    ["shwapno", "shwapno", "2026-09-07.1", { hosts: ["shwapno.com"], discovery: "product-sitemap", productSitemapUrl: "https://www.shwapno.com/sitemap-products.xml", browserFallback: true }],
    ["othoba", "othoba", "2026-09-06.1", { hosts: ["othoba.com"], discovery: "food-grocery", categoryUrl: "https://othoba.com/food-grocery", pageCount: 5, categorySelectors: { name: ".product-name a", url: ".product-name a@href", image: "img.prdImg@src" }, detailSelectors: { name: "h1.product-title[itemprop=name], [itemprop=name]", price: ".new-price[itemprop=price]@content", url: "[itemprop=url]@href", availability: "[itemprop=availability]@href", image: "[itemprop=image]@src" } }],
    ["meena", "meena", "2026-09-07.1", { apiBase: "https://mbonlineapi.com/api/front", productBaseUrl: "https://meenabazaronline.com", categoriesUrl: "https://mbonlineapi.com/api/front/nav/categories/list", subUnitId: 2 }],
  ] as const;
  const definitionIds = new Map<string, string>();
  for (const [key, adapterKey, version, config] of specialized) {
    const row = await db.harvestDefinition.upsert({ where: { key }, create: { key, adapterKey, version, strategy: adapterKey === "meena" ? "JSON" : "HTTP", config: JSON.stringify(config), enabled: true, notes: "Database-owned provider configuration." }, update: { adapterKey, version, config: JSON.stringify(config), enabled: true } });
    definitionIds.set(key, row.id);
  }
  const bangladeshId = countryIds.get("bd");
  if (!bangladeshId) throw new Error("Missing country bd");
  for (const shop of bangladeshShops) {
    await db.shop.upsert({
      where: { key: shop.key },
      create: { countryId: bangladeshId, key: shop.key, slug: shop.slug, name: shop.name, tagline: shop.tagline, website: shop.website, color: shop.color, siteCategory: "market", status: "ACTIVE", adapterKey: shop.adapterKey, harvestDefinitionId: definitionIds.get(shop.adapterKey), adapterMode: "live", syncEnabled: true, syncIntervalHours: shop.interval, scheduleTimezone: "Asia/Dhaka", scheduleWindowStart: "00:00", scheduleWindowEnd: "23:59", scheduleMaxItems: 80 },
      update: { countryId: bangladeshId, slug: shop.slug, name: shop.name, tagline: shop.tagline, website: shop.website, color: shop.color, status: "ACTIVE", adapterKey: shop.adapterKey, harvestDefinitionId: definitionIds.get(shop.adapterKey), adapterMode: "live" },
    });
  }
  for (const site of COUNTRY_IMPORTERS) {
    const adapterKey = site.adapterKey ?? site.key;
    const version = site.version ?? "2026-09-07.2";
    const row = await db.harvestDefinition.upsert({ where: { key: site.key }, create: { key: site.key, adapterKey, version, strategy: site.strategy ?? "HTTP", config: JSON.stringify(site.config), enabled: site.enabled, notes: site.notes }, update: { adapterKey, version, strategy: site.strategy ?? "HTTP", config: JSON.stringify(site.config), enabled: site.enabled, notes: site.notes } });
    definitionIds.set(site.key, row.id);
    const countryId = countryIds.get(site.countrySlug);
    if (!countryId) throw new Error(`Missing country ${site.countrySlug}`);
    await db.shop.upsert({ where: { key: `shop-${site.key}` }, create: { countryId, key: `shop-${site.key}`, slug: site.key, name: site.name, tagline: `${site.name} online market`, website: site.website, color: "#2563EB", siteCategory: "market", status: "ACTIVE", adapterKey, harvestDefinitionId: row.id, adapterMode: "live", syncEnabled: site.enabled, syncIntervalHours: 24, scheduleTimezone: "UTC", scheduleWindowStart: "00:00", scheduleWindowEnd: "23:59", scheduleMaxItems: 80 }, update: { countryId, name: site.name, website: site.website, adapterKey, harvestDefinitionId: row.id, adapterMode: "live", syncEnabled: site.enabled ? undefined : false } });
  }
  await db.harvestDefinition.updateMany({ where: { key: { in: retiredKeys } }, data: { enabled: false, notes: "Retired after live contract audit; replaced by a current major retailer target." } });
  await db.shop.updateMany({ where: { key: { in: retiredKeys.map((key) => `shop-${key}`) } }, data: { status: "INACTIVE", syncEnabled: false } });
  console.log(`Registered ${COUNTRY_IMPORTERS.length + specialized.length} DB-driven country importer definitions across ${countryIds.size} countries; ${COUNTRY_IMPORTERS.filter((site) => site.enabled).length + specialized.length} are enabled and the remainder are safely disabled pending a session/feed.`);
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => db.$disconnect());
