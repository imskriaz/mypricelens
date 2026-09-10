/**
 * PriceLens real-data baseline.
 *
 * This seed is intentionally destructive and loopback-only. It creates no
 * products, listings, prices, reports, activity, or demo users. Those records
 * must come from a real importer or an explicit user/admin workflow.
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
import { LOCAL_ACCOUNT_EMAIL } from "../src/lib/local-account";
import { CONFIG_DEFS } from "../src/lib/config";
import { COUNTRY_IMPORTERS } from "../imports/src/definitions/site-registry";

const db = new PrismaClient();

const categories = [
  ["groceries", "Groceries", "🛒", ["grocery", "food", "staple"]],
  ["rice-grains", "Rice & grains", "🍚", ["rice", "grain", "atta", "flour", "dal", "pulse"]],
  ["oil-ghee", "Oil & ghee", "🫗", ["oil", "ghee", "butter", "soybean", "mustard"]],
  ["bakery-pantry", "Bakery & pantry", "🍞", ["bread", "bakery", "sugar", "salt", "noodle", "spice"]],
  ["vegetables", "Vegetables", "🥕", ["vegetable", "onion", "potato", "tomato", "garlic", "ginger"]],
  ["fruits", "Fruits", "🍎", ["fruit", "apple", "orange", "banana", "mango", "guava"]],
  ["dairy-eggs", "Dairy & eggs", "🥛", ["milk", "egg", "cheese", "curd", "yogurt"]],
  ["meat-fish", "Meat & fish", "🐟", ["fish", "chicken", "beef", "mutton", "meat"]],
  ["beverages", "Beverages", "🥤", ["tea", "coffee", "juice", "drink", "water"]],
  ["household", "Household", "🧼", ["detergent", "cleaner", "tissue", "dishwash", "laundry"]],
  ["personal-care", "Personal care", "🧴", ["soap", "shampoo", "toothpaste", "lotion", "care"]],
  ["toys-games", "Toys & games", "🎲", ["toy", "game", "puzzle", "doll", "ball"]],
  ["stationery-books", "Stationery & books", "📚", ["book", "pencil", "pen", "paper"]],
  ["beauty-cosmetics", "Beauty & cosmetics", "💄", ["cosmetic", "makeup", "serum", "skincare"]],
  ["clothing-accessories", "Clothing & accessories", "👜", ["shirt", "dress", "bag", "shoe"]],
  ["electronics", "Electronics", "🔌", ["charger", "battery", "microphone", "speaker"]],
  ["home-kitchen", "Home & kitchen", "🍳", ["kitchen", "pan", "pot", "plate"]],
  ["sports-outdoors", "Sports & outdoors", "⚽", ["football", "cricket", "fitness", "yoga"]],
  ["baby-kids", "Baby & kids", "🧸", ["baby", "diaper", "infant"]],
  ["automotive-tools", "Automotive & tools", "🛠️", ["car", "bike", "tool", "drill"]],
  ["general-merchandise", "General merchandise", "📦", []],
  ["uncategorized", "Other market item", "📦", []],
] as const;

const genericProducts = [
  ["rice", "Rice", "rice-grains", ["rice", "chal", "chawal"], null],
  ["basmati-rice", "Basmati Rice", "rice-grains", ["basmati rice", "basmati"], "rice"],
  ["flour", "Flour", "rice-grains", ["flour", "maida"], null],
  ["atta", "Atta", "rice-grains", ["atta", "wheat flour"], null],
  ["lentils", "Lentils", "rice-grains", ["dal", "lentil", "pulse", "masoor", "mung", "moong"], null],
  ["mustard-oil", "Mustard Oil", "oil-ghee", ["mustard oil", "sarisha oil"], null],
  ["soyabean-oil", "Soyabean Oil", "oil-ghee", ["soyabean oil", "soybean oil"], null],
  ["sunflower-oil", "Sunflower Oil", "oil-ghee", ["sunflower oil"], null],
  ["olive-oil", "Olive Oil", "oil-ghee", ["olive oil"], null],
  ["coconut-oil", "Coconut Oil", "oil-ghee", ["coconut oil"], null],
  ["blended-oil", "Blended Oil", "oil-ghee", ["blended oil", "cooking oil"], null],
  ["ghee", "Ghee", "oil-ghee", ["ghee"], null],
  ["bread", "Bread", "bakery-pantry", ["bread", "bun", "toast", "rusk"], null],
  ["sugar", "Sugar", "bakery-pantry", ["sugar"], null],
  ["salt", "Salt", "bakery-pantry", ["salt"], null],
  ["noodles", "Noodles", "bakery-pantry", ["noodle", "noodles", "vermicelli", "semai"], null],
  ["spices", "Spices", "bakery-pantry", ["spice", "masala", "turmeric"], null],
  ["vegetables", "Vegetables", "vegetables", ["vegetable"], null],
  ["potatoes", "Potatoes", "vegetables", ["potato", "aloo"], "vegetables"],
  ["onions", "Onions", "vegetables", ["onion", "peyaj"], "vegetables"],
  ["tomatoes", "Tomatoes", "vegetables", ["tomato"], "vegetables"],
  ["fruits", "Fruits", "fruits", ["fruit"], null],
  ["apples", "Apples", "fruits", ["apple"], "fruits"],
  ["bananas", "Bananas", "fruits", ["banana"], "fruits"],
  ["milk-powder", "Milk powder", "dairy-eggs", ["milk powder", "powdered milk", "full cream milk"], null],
  ["liquid-milk", "Liquid milk", "dairy-eggs", ["fresh milk", "liquid milk", "pasteurised milk", "uht milk"], null],
  ["eggs", "Eggs", "dairy-eggs", ["egg", "eggs"], null],
  ["cheese", "Cheese", "dairy-eggs", ["cheese", "paneer"], null],
  ["yogurt", "Yogurt", "dairy-eggs", ["yogurt", "yoghurt", "curd", "doi"], null],
  ["fish", "Fish", "meat-fish", ["fish", "hilsa", "ilish", "rui", "katla", "tilapia"], null],
  ["chicken", "Chicken", "meat-fish", ["chicken", "broiler", "poultry", "murgi"], null],
  ["beef", "Beef", "meat-fish", ["beef"], null],
  ["mutton", "Mutton", "meat-fish", ["mutton", "lamb", "goat"], null],
  ["tea", "Tea", "beverages", ["tea"], null],
  ["coffee", "Coffee", "beverages", ["coffee", "nescafe", "latte"], null],
  ["juice", "Juice", "beverages", ["juice"], null],
  ["water", "Water", "beverages", ["water"], null],
  ["detergent", "Detergent", "household", ["detergent", "washing powder", "laundry"], null],
  ["cleaner", "Cleaner", "household", ["cleaner", "bleach", "harpic"], null],
  ["aerosol", "Aerosol", "household", ["aerosol", "aerosol spray"], null],
  ["tissue", "Tissue", "household", ["tissue", "paper towel"], null],
  ["dishwashing", "Dishwashing", "household", ["dishwash", "dishwashing"], null],
  ["soap", "Soap", "personal-care", ["soap", "body wash"], null],
  ["shampoo", "Shampoo", "personal-care", ["shampoo", "conditioner"], null],
  ["toothpaste", "Toothpaste", "personal-care", ["toothpaste", "tooth powder"], null],
  ["lotion", "Lotion", "personal-care", ["lotion", "moisturizer", "moisturiser"], null],
  ["toys-games", "Toys & games", "toys-games", ["toy", "game", "puzzle", "doll", "ball"], null],
  ["stationery-books", "Stationery & books", "stationery-books", ["book", "pencil", "pen", "paper"], null],
  ["beauty-cosmetics", "Beauty & cosmetics", "beauty-cosmetics", ["cosmetic", "makeup", "serum", "skincare"], null],
  ["clothing-accessories", "Clothing & accessories", "clothing-accessories", ["shirt", "dress", "bag", "shoe"], null],
  ["electronics", "Electronics", "electronics", ["charger", "battery", "microphone", "speaker"], null],
  ["home-kitchen", "Home & kitchen", "home-kitchen", ["kitchen", "pan", "pot", "plate"], null],
  ["sports-outdoors", "Sports & outdoors", "sports-outdoors", ["football", "cricket", "fitness", "yoga"], null],
  ["baby-kids", "Baby & kids", "baby-kids", ["baby", "diaper", "infant"], null],
  ["automotive-tools", "Automotive & tools", "automotive-tools", ["car", "bike", "tool", "drill"], null],
  ["general-merchandise", "General merchandise", "general-merchandise", [], null],
] as const;

const definitions = [
  { key: "chaldal", adapterKey: "chaldal", version: "2026-09-09.1", strategy: "HTTP", config: { hosts: ["chaldal.com"], discovery: "embedded-category-state", categoryUrls: ["https://chaldal.com/flour", "https://chaldal.com/oil", "https://chaldal.com/dal-or-lentil", "https://chaldal.com/fresh-vegetable", "https://chaldal.com/fresh-fruit", "https://chaldal.com/milk", "https://chaldal.com/eggs", "https://chaldal.com/meat-fish", "https://chaldal.com/beverages", "https://chaldal.com/cleaning", "https://chaldal.com/personal-care"], proof: "detail-page-state" }, notes: "Public server-rendered category/product state with stable category cursors and exact product detail refresh." },
  { key: "daraz", adapterKey: "daraz", version: "2026-09-07.1", strategy: "HTTP", config: { hosts: ["daraz.com.bd"], discovery: "embedded-json", catalogUrl: "https://www.daraz.com.bd/dmart/", browserFallback: true, proof: "detail-page" }, notes: "Daraz Mart embedded catalog data with detail-page refresh and challenge-only browser fallback." },
  { key: "shwapno", adapterKey: "shwapno", version: "2026-09-07.1", strategy: "HTTP", config: { hosts: ["shwapno.com"], discovery: "product-sitemap", productSitemapUrl: "https://www.shwapno.com/sitemap-products.xml", browserFallback: true, proof: "detail-page" }, notes: "Product sitemap cursor followed by exact product detail pages." },
  { key: "othoba", adapterKey: "othoba", version: "2026-09-06.1", strategy: "HTTP", config: { hosts: ["othoba.com"], discovery: "food-grocery", categoryUrl: "https://othoba.com/food-grocery", pageCount: 5, categorySelectors: { name: ".product-name a", url: ".product-name a@href", image: "img.prdImg@src" }, detailSelectors: { name: "h1.product-title[itemprop=name], [itemprop=name]", price: ".new-price[itemprop=price]@content", url: "[itemprop=url]@href", availability: "[itemprop=availability]@href", image: "[itemprop=image]@src" }, proof: "detail-page" }, notes: "Bounded category discovery and exact approved detail refresh." },
  { key: "meena", adapterKey: "meena", version: "2026-09-07.1", strategy: "JSON", config: { apiBase: "https://mbonlineapi.com/api/front", productBaseUrl: "https://meenabazaronline.com", categoriesUrl: "https://mbonlineapi.com/api/front/nav/categories/list", subUnitId: 2 }, notes: "Public category and product APIs with resumable cursors." },
] as const;

const countryDefinitions = COUNTRY_IMPORTERS.map((site) => ({ key: site.key, adapterKey: site.adapterKey ?? site.key, version: site.version ?? "2026-09-07.2", strategy: site.strategy ?? "HTTP", config: site.config, notes: site.notes, enabled: site.enabled }));

const shops = [
  { key: "bd-daraz", slug: "daraz-mart", name: "Daraz Mart", tagline: "Daraz online market", website: "https://www.daraz.com.bd/dmart/", color: "#F57224", adapterKey: "daraz", interval: 12 },
  { key: "bd-shwapno", slug: "shwapno", name: "Shwapno", tagline: "Daily bazar online", website: "https://www.shwapno.com/", color: "#E4322B", adapterKey: "shwapno", interval: 24 },
  { key: "bd-chaldal", slug: "chaldal", name: "Chaldal", tagline: "Market essentials delivered in an hour", website: "https://chaldal.com/", color: "#6BAF3F", adapterKey: "chaldal", interval: 24 },
  { key: "bd-othoba", slug: "othoba", name: "Othoba", tagline: "PRAN-RFL group online shop", website: "https://othoba.com/food-grocery", color: "#9B5DE5", adapterKey: "othoba", interval: 24 },
  { key: "bd-meena", slug: "meena-bazar", name: "Meena Bazar", tagline: "Neighbourhood supermarket online", website: "https://meenabazaronline.com/", color: "#14B8A6", adapterKey: "meena", interval: 24 },
] as const;

async function main() {
  const rawUrl = process.env.DATABASE_URL;
  const password = process.env.DEV_SEED_PASSWORD?.trim() ?? "";
  if (!rawUrl) throw new Error("DATABASE_URL is required for the local seed");
  if (password.length < 8 || password.length > 256) throw new Error("DEV_SEED_PASSWORD must contain 8 to 256 characters in the ignored .env.local file");
  const url = new URL(rawUrl);
  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname)) throw new Error("Refusing destructive seed: DATABASE_URL must target loopback PostgreSQL");
  if (databaseName !== "mypricelens_local" && process.env.PRICE_LENS_ALLOW_DESTRUCTIVE_SEED !== "true") throw new Error("Refusing destructive seed outside the explicitly disposable local database");
  const passwordHash = await hashPassword(password);

  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`DO $$ DECLARE row record; BEGIN FOR row IN SELECT tablename FROM pg_tables WHERE schemaname=current_schema() AND tablename <> '_prisma_migrations' LOOP EXECUTE format('TRUNCATE TABLE %I.%I CASCADE', current_schema(), row.tablename); END LOOP; END $$;`);
    const countryRows = [
      { slug: "bd", name: "Bangladesh", code: "BD", currency: "BDT", currencySymbol: "৳", flag: "🇧🇩", isDefault: true, sortOrder: 1 },
      { slug: "in", name: "India", code: "IN", currency: "INR", currencySymbol: "₹", flag: "🇮🇳", isDefault: false, sortOrder: 2 },
      { slug: "np", name: "Nepal", code: "NP", currency: "NPR", currencySymbol: "रू", flag: "🇳🇵", isDefault: false, sortOrder: 3 },
      { slug: "pk", name: "Pakistan", code: "PK", currency: "PKR", currencySymbol: "₨", flag: "🇵🇰", isDefault: false, sortOrder: 4 },
      { slug: "lk", name: "Sri Lanka", code: "LK", currency: "LKR", currencySymbol: "Rs", flag: "🇱🇰", isDefault: false, sortOrder: 5 },
    ] as const;
    const countries = new Map<string, { id: string }>();
    for (const row of countryRows) countries.set(row.slug, await tx.country.create({ data: { ...row, active: true } }));
    const country = countries.get("bd")!;
    await tx.user.create({ data: { email: LOCAL_ACCOUNT_EMAIL, name: "MyPriceLens Admin", role: "SUPER_ADMIN", roles: JSON.stringify(["USER", "SUPER_ADMIN"]), passwordHash, active: true } });
    const categoryIdentityIds = new Map<string, string>();
    for (const [slug, name, emoji, keywords] of categories) {
      const canonical = await tx.categoryIdentity.create({ data: { slug, name, emoji } });
      categoryIdentityIds.set(slug, canonical.id);
      for (const countryRow of countries.values()) {
        await tx.category.create({ data: { canonicalCategoryId: canonical.id, countryId: countryRow.id, slug, name, emoji, status: "ACTIVE", origin: "STANDARD", meta: { create: { keywords: JSON.stringify(keywords) } } } });
      }
    }
    const grocerySubcategorySlugs = ["rice-grains", "oil-ghee", "bakery-pantry", "vegetables", "fruits", "dairy-eggs", "meat-fish", "beverages"];
    for (const countryRow of countries.values()) {
      const grocery = await tx.category.findUniqueOrThrow({ where: { countryId_slug: { countryId: countryRow.id, slug: "groceries" } }, select: { id: true } });
      await tx.category.updateMany({ where: { countryId: countryRow.id, slug: { in: grocerySubcategorySlugs } }, data: { parentId: grocery.id } });
    }
    const genericIds = new Map<string, string>();
    for (const [slug, name, categorySlug, keywords] of genericProducts) {
      const generic = await tx.genericProduct.create({ data: { categoryIdentityId: categoryIdentityIds.get(categorySlug)!, slug, name, keywords: JSON.stringify(keywords) } });
      genericIds.set(slug, generic.id);
    }
    for (const [slug, , , , parentSlug] of genericProducts) {
      if (parentSlug) await tx.genericProduct.update({ where: { id: genericIds.get(slug)! }, data: { parentId: genericIds.get(parentSlug)! } });
    }
    const definitionIds = new Map<string, string>();
    for (const definition of [...definitions, ...countryDefinitions]) {
      const row = await tx.harvestDefinition.create({ data: { key: definition.key, adapterKey: definition.adapterKey, version: definition.version, strategy: definition.strategy, config: JSON.stringify(definition.config), notes: definition.notes, enabled: "enabled" in definition ? definition.enabled : true } });
      definitionIds.set(definition.key, row.id);
    }
    for (const shop of shops) {
      await tx.shop.create({ data: { countryId: country.id, key: shop.key, slug: shop.slug, name: shop.name, tagline: shop.tagline, website: shop.website, color: shop.color, siteCategory: "market", status: "ACTIVE", adapterKey: shop.adapterKey, harvestDefinitionId: definitionIds.get(shop.adapterKey), adapterMode: "live", syncEnabled: true, syncIntervalHours: shop.interval, scheduleTimezone: "Asia/Dhaka", scheduleWindowStart: "00:00", scheduleWindowEnd: "23:59", scheduleMaxItems: 80 } });
    }
    for (const site of COUNTRY_IMPORTERS) {
      const definition = countryDefinitions.find((row) => row.key === site.key)!;
      const countryRow = countries.get(site.countrySlug)!;
      await tx.shop.create({ data: { countryId: countryRow.id, key: `shop-${site.key}`, slug: site.key, name: site.name, tagline: `${site.name} online market`, website: site.website, color: "#2563EB", siteCategory: "market", status: "ACTIVE", adapterKey: site.adapterKey ?? site.key, harvestDefinitionId: definitionIds.get(site.key), adapterMode: "live", syncEnabled: site.enabled, syncIntervalHours: 24, scheduleTimezone: "UTC", scheduleWindowStart: "00:00", scheduleWindowEnd: "23:59", scheduleMaxItems: 80 } });
    }
    for (const def of CONFIG_DEFS) await tx.siteConfig.create({ data: { key: def.key, value: String(def.key === "sync.adapterMode" ? "live" : def.default), type: def.type, category: def.category, label: def.label, hint: def.hint } });
  }, { maxWait: 15_000, timeout: 10 * 60_000 });
  console.log("Real baseline ready: five-country shared taxonomy, 25 importer targets, one super-admin, and no synthetic catalog data.");
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => db.$disconnect());
