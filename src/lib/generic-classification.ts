export type GenericCatalogChoice = {
  id: string;
  slug: string;
  name: string;
  keywords: string[];
  categoryIdentityId: string;
  parentName?: string | null;
};

const FALLBACK_SLUG_BY_CATEGORY: Record<string, string> = {
  household: "household-supply",
  "personal-care": "personal-care-item",
  "oil-ghee": "edible-oil-or-fat",
  "bakery-pantry": "pantry-food",
  vegetables: "vegetable",
  fruits: "fruit",
  "dairy-eggs": "dairy-or-egg-product",
  "meat-fish": "meat-or-seafood-product",
  beverages: "beverage",
  "rice-grains": "grain-product",
  "toys-games": "toy",
  "stationery-books": "stationery-or-book",
  "beauty-cosmetics": "cosmetic",
  "clothing-accessories": "clothing-or-accessory",
  electronics: "electronic-device",
  "home-kitchen": "home-or-kitchen-item",
  "sports-outdoors": "sporting-or-outdoor-item",
  "baby-kids": "baby-or-kids-product",
  "automotive-tools": "automotive-or-tool-item",
  "general-merchandise": "general-product",
  "pet-supplies": "pet-supply",
  uncategorized: "general-product",
};

const FALLBACK_NAME_BY_SLUG: Record<string, string> = {
  "household-supply": "Household supply", "personal-care-item": "Personal care product",
  "edible-oil-or-fat": "Edible oil or fat", "pantry-food": "Pantry food", vegetable: "Vegetable",
  fruit: "Fruit", "dairy-or-egg-product": "Dairy or egg product", "meat-or-seafood-product": "Meat or seafood product",
  beverage: "Beverage", "grain-product": "Grain product", toy: "Toy", "stationery-or-book": "Stationery or book",
  cosmetic: "Cosmetic", "clothing-or-accessory": "Clothing or accessory", "electronic-device": "Electronic device",
  "home-or-kitchen-item": "Home or kitchen item", "sporting-or-outdoor-item": "Sporting or outdoor item",
  "baby-or-kids-product": "Baby or kids product", "automotive-or-tool-item": "Automotive or tool item",
  "general-product": "General product", "pet-supply": "Pet supply",
};

export function fallbackGenericSlug(categorySlug: string): string {
  return FALLBACK_SLUG_BY_CATEGORY[categorySlug] ?? "general-product";
}

export function fallbackGenericName(slug: string): string {
  return FALLBACK_NAME_BY_SLUG[slug] ?? "General product";
}

export function normalizeGenericText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}

function parseObject(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return null; }
}

/** Extract a provider's explicit product-type leaf without trusting it as an ID. */
export function extractProviderProductType(raw: string | null | undefined): string | null {
  const outer = parseObject(raw);
  if (!outer || typeof outer !== "object") return null;
  const record = (outer as Record<string, unknown>).record;
  const source = record && typeof record === "object" ? record as Record<string, unknown> : outer as Record<string, unknown>;
  const attributes = parseObject(source.attributes);
  if (attributes && typeof attributes === "object") {
    const leaf = (attributes as Record<string, unknown>)["l3-category"];
    if (Array.isArray(leaf) && typeof leaf[0] === "string" && leaf[0].trim()) return leaf[0].trim().slice(0, 120);
  }
  const productType = typeof source.product_type === "string" ? source.product_type.trim() : "";
  if (!productType || /^(?:toys?|grocery|daily essentials|packaged food|snacks?\s*&\s*beverages|toddler essentials|general goods|non grocery)$/i.test(productType)) return null;
  return productType.slice(0, 120);
}

function containsPhrase(haystack: string, needle: string): boolean {
  const normalizedNeedle = normalizeGenericText(needle);
  return Boolean(normalizedNeedle) && ` ${haystack} `.includes(` ${normalizedNeedle} `);
}

export function chooseConcreteGeneric(input: {
  name: string;
  providerType?: string | null;
  categorySlug: string;
  categoryIdentityId: string;
  choices: GenericCatalogChoice[];
}): GenericCatalogChoice | null {
  const available = input.choices.filter((choice) =>
    choice.categoryIdentityId === input.categoryIdentityId &&
    !choice.slug.startsWith("category-") && !choice.slug.startsWith("auto-"));
  const providerType = normalizeGenericText(input.providerType ?? "");
  if (providerType) {
    const exactType = available.find((choice) => normalizeGenericText(choice.name) === providerType);
    if (exactType) return exactType;
  }
  const haystack = normalizeGenericText(input.name);
  const ranked = available.flatMap((choice) => {
    const terms = [choice.name, ...choice.keywords]
      .map(normalizeGenericText).filter((term) => term.length >= 2);
    const matched = terms.filter((term) => containsPhrase(haystack, term))
      .sort((a, b) => b.split(" ").length - a.split(" ").length || b.length - a.length)[0];
    return matched ? [{ choice, score: matched.split(" ").length * 100 + matched.length + (choice.parentName ? 10 : 0) }] : [];
  }).sort((a, b) => b.score - a.score || a.choice.name.localeCompare(b.choice.name));
  if (ranked[0]) return ranked[0].choice;
  const fallbackSlug = FALLBACK_SLUG_BY_CATEGORY[input.categorySlug] ?? "general-product";
  return available.find((choice) => choice.slug === fallbackSlug) ?? null;
}
