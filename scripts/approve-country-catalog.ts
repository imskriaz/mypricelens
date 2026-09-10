import { config as loadEnv } from "dotenv";
import type { Prisma } from "@prisma/client";
import {
  deriveExactCatalogIdentity,
  exactCatalogMatchKey,
  exactCatalogSlug,
  type ExactCatalogIdentity,
} from "../src/lib/catalog-identity";
import { chooseConcreteGeneric, extractProviderProductType } from "../src/lib/generic-classification";

loadEnv({ path: ".env.local", quiet: true });

type Options = {
  apply: boolean;
  batchSize: number;
  country?: string;
  limit: number;
  minConfidence: number;
  reviewer?: string;
};

type CategoryRow = {
  id: string;
  countryId: string;
  slug: string;
  name: string;
  parentId: string | null;
  canonicalCategory: { id: string; slug: string };
  meta: { keywords: string; aliases: string; brands: string; units: string } | null;
};

type SourceRow = Prisma.ListingSourceGetPayload<{
  include: {
    shop: { include: { country: true; harvestDefinition: true } };
    harvestAttempt: true;
  };
}>;

type CategoryChoice = {
  id: string;
  canonicalSlug: string;
  confidence: number;
  rationale: string;
};

type IdentityChoice = ExactCatalogIdentity;

type GenericRow = {
  id: string;
  slug: string;
  name: string;
  keywords: string;
  categoryIdentityId: string;
  parentId: string | null;
};

type GenericChoice = {
  id: string;
  name: string;
  rationale: string;
};

type Decision = {
  source: SourceRow;
  normalizedName: string;
  normalizedBrand: string | null;
  category: CategoryChoice;
  identity: IdentityChoice;
  generic: GenericChoice | null;
  matchKey: string;
  confidence: number;
  // Exact products remain as detail records. Linking several shop sources to
  // one verified exact identity is automatic; it is not a destructive raw
  // source merge and is not exposed as an approval choice.
  action: "CREATE_PRODUCT" | "LINK_EXACT_PRODUCT";
  rationale: string;
};

type Review = {
  id: string;
  shop: string;
  country: string;
  name: string;
  reason: string;
};

const CATEGORY_RULES: Record<string, string[]> = {
  "bakery-pantry": ["fried dal", "fried lentil", "curry masala", "biryani mix", "biscuit", "cookie", "chocolate", "chips", "snack", "noodle", "pasta", "sauce", "ketchup", "pickle", "honey", "bread", "cake", "spice", "masala", "sugar", "salt"],
  "meat-fish": ["raw beef", "beef cut", "raw chicken", "chicken breast", "whole chicken", "raw fish", "fish fillet", "hilsa", "ilish", "rui", "katla", "tilapia", "raw shrimp", "raw prawn"],
  "toys-games": ["fishing game", "bath toy", "toy", "doll", "puzzle", "building blocks", "board game", "action figure"],
  "stationery-books": ["oil pastel", "pencil", "marker", "eraser", "notebook", "book"],
  "pet-supplies": ["cat food", "dog food", "pet food", "whiskas"],
  "rice": ["rice", "basmati", "miniket", "nazir", "chinigura", "kataribhog", "chawal"],
  "rice-grains": ["grain", "barley", "oats", "quinoa", "cereal"],
  "flour-atta": ["flour", "atta", "maida", "wheat flour"],
  "suji-semolina": ["suji", "semolina", "rava"],
  "dal-pulses": ["dal", "lentil", "pulse", "masoor", "mung", "moong", "chickpea", "chola", "toor"],
  "cooking-oil": ["cooking oil", "soybean oil", "soyabean oil", "sunflower oil", "mustard oil", "canola oil", "palm oil"],
  "ghee-butter": ["ghee", "butter", "margarine"],
  "root-vegetables": ["onion", "potato", "garlic", "ginger", "radish", "carrot", "beet", "aloo", "peyaj"],
  "cooking-vegetables": ["tomato", "brinjal", "eggplant", "gourd", "okra", "pumpkin", "cauliflower", "cabbage", "vegetable"],
  "chillies-herbs": ["chilli", "chili", "coriander", "mint", "spinach", "leek", "herb"],
  "local-fruits": ["banana", "papaya", "guava", "jackfruit", "melon", "lychee", "lichi", "mango"],
  "imported-fruits": ["apple", "orange", "grape", "pear", "mandarin", "pomegranate", "kiwi"],
  "chicken": ["chicken", "broiler", "poultry", "murgi"],
  "red-meat": ["beef", "mutton", "lamb", "goat", "red meat"],
  "fish": ["fish", "rui", "hilsa", "ilish", "katla", "tilapia", "shrimp", "prawn"],
  "eggs": ["egg", "eggs"],
  "milk": ["milk", "milk powder", "full cream"],
  "dairy-other": ["yogurt", "yoghurt", "curd", "doi", "cheese", "paneer", "cream"],
  "bread-bakery": ["fried dal", "fried lentil", "bread", "bun", "toast", "cake", "rusk", "bakery"],
  "pantry-staples": ["fried dal", "fried lentil", "curry masala", "biryani mix", "sugar", "salt", "noodle", "vermicelli", "semai", "spice", "turmeric", "masala", "honey"],
  "tea-coffee": ["tea", "coffee", "nescafe", "latte"],
  "soft-drinks-juice": ["juice", "soft drink", "cola", "soda", "sprite", "fanta", "coke", "beverage"],
  "laundry-cleaning": ["detergent", "washing powder", "cleaner", "dishwash", "harpic", "bleach", "laundry"],
  "personal-care": ["soap", "shampoo", "conditioner", "face wash", "lotion", "toothpaste", "deodorant", "cosmetic", "foundation", "lip balm", "nail enamel"],
  "baby-food": ["baby food", "infant formula", "cerelac"],
  "poultry-feed": ["poultry feed", "chicken feed", "bird feed"],
};

const CHALLENGE = /(?:captcha|access denied|verify you are human|cloudflare attention required)/i;
const VARIETY_RULES: { value: string; terms: string[] }[] = [
  { value: "Nazirshail", terms: ["nazirshail", "nazir shail", "nazir sail", "nazir"] },
  { value: "Basmati", terms: ["basmati"] },
  { value: "Miniket", terms: ["miniket", "mini ket"] },
  { value: "Chinigura", terms: ["chinigura", "chini gura"] },
  { value: "Kataribhog", terms: ["kataribhog", "katari bhog"] },
  { value: "Jasmine", terms: ["jasmine"] },
  { value: "Parboiled", terms: ["parboiled", "par boiled"] },
  { value: "Brown", terms: ["brown rice"] },
  { value: "Red", terms: ["red rice"] },
];

const NON_BRAND_LEAD_WORDS = new Set([
  "apple", "banana", "beef", "bread", "chicken", "coffee", "dal", "detergent", "egg", "eggs", "fish",
  "flour", "fresh", "fruit", "ghee", "guava", "juice", "lentil", "milk", "mutton", "noodle", "noodles",
  "oil", "onion", "potato", "rice", "salt", "shampoo", "soap", "spice", "sugar", "tea", "tomato",
  "toothpaste", "vegetable", "water", "yogurt", "dr", "mr", "mrs", "the", "premium", "organic",
]);

function parseOptions(argv: string[]): Options {
  const value = (name: string) => argv.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const integer = (name: string, fallback: number, min: number, max: number) => {
    const raw = value(name);
    if (raw == null) return fallback;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new Error(`${name} must be an integer from ${min} to ${max}`);
    return parsed;
  };
  const country = value("--country")?.trim().toLowerCase();
  if (country && !/^[a-z]{2}$/.test(country)) throw new Error("--country must be a two-letter country slug");
  return {
    apply: argv.includes("--apply"),
    batchSize: integer("--batch-size", 200, 1, 1_000),
    country,
    limit: integer("--limit", 1_000_000, 1, 1_000_000),
    minConfidence: integer("--min-confidence", 82, 70, 100),
    reviewer: value("--reviewer")?.trim().toLowerCase(),
  };
}

function normalizeText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("en")
    .replace(/[’'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanCandidateName(raw: string | null, sourceUrl: string): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  const heading = value.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1];
  const stripped = (heading ?? value).replace(/<[^>]+>/g, " ").replace(/&amp;/gi, "&").replace(/&apos;|&#39;/gi, "'").replace(/&quot;/gi, '"').replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
  if (stripped && stripped.length <= 300 && !/[{}]/.test(stripped)) return stripped;
  try {
    const slug = new URL(sourceUrl).pathname.split("/").filter(Boolean).at(-1)?.replace(/\.[a-z0-9]+$/i, "") ?? "";
    const fallback = slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()).trim();
    return fallback.slice(0, 300) || null;
  } catch { return null; }
}

function stableJsonArray(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.map(String).map(normalizeText).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function metadataObject(raw: string | null): unknown {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function walkMetadata(value: unknown, visit: (key: string, value: unknown) => void, depth = 0): void {
  if (depth > 5 || value == null) return;
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 100)) walkMetadata(item, visit, depth + 1);
    return;
  }
  if (typeof value !== "object") return;
  for (const [key, nested] of Object.entries(value as Record<string, unknown>).slice(0, 100)) {
    visit(key, nested);
    walkMetadata(nested, visit, depth + 1);
  }
}

function metadataCategoryText(raw: string | null): string {
  const values: string[] = [];
  walkMetadata(metadataObject(raw), (key, value) => {
    if (!/(?:category|collection|department|product.?type|tags?)/i.test(key)) return;
    if (typeof value === "string" || typeof value === "number") values.push(String(value));
    if (Array.isArray(value)) values.push(...value.filter((item) => typeof item === "string").map(String));
  });
  return values.join(" ").slice(0, 4_000);
}

function identityFor(source: SourceRow): IdentityChoice | Review {
  const name = source.candidateName?.trim() ?? "";
  if (name.length < 3 || name.length > 300 || CHALLENGE.test(name)) return review(source, "invalid or challenge-like product name");
  try {
    return deriveExactCatalogIdentity({
      name,
      unit: source.candidateUnit,
      brand: source.candidateBrand,
      candidateMeta: source.candidateMeta,
    });
  } catch {
    return review(source, "name has no stable product tokens");
  }
}

function review(source: SourceRow, reason: string): Review {
  return { id: source.id, shop: source.shop.key, country: source.shop.country.slug, name: source.candidateName ?? "", reason };
}

function validSource(source: SourceRow): string | null {
  if (!source.shop.country.active || source.shop.status !== "ACTIVE") return "shop or country is inactive";
  if (!source.shop.harvestDefinition?.enabled) return "shop harvest definition is disabled";
  if (!source.harvestAttempt || !["SUCCESS", "PARTIAL"].includes(source.harvestAttempt.status)) return "no successful provider harvest attempt";
  if (source.harvestAttempt.challengeType) return `harvest was challenged (${source.harvestAttempt.challengeType})`;
  if (!Number.isFinite(source.candidatePrice) || Number(source.candidatePrice) <= 0 || Number(source.candidatePrice) > 100_000_000) return "candidate price is not a finite positive provider value";
  if (typeof source.candidateInStock !== "boolean") return "provider stock state is missing";
  try {
    const item = new URL(source.canonicalUrl);
    const shop = new URL(source.shop.website);
    if (!/^https?:$/.test(item.protocol) || item.username || item.password) return "candidate URL is not a public HTTP URL";
    const itemHost = item.hostname.replace(/^www\./, "");
    const shopHost = shop.hostname.replace(/^www\./, "");
    if (itemHost !== shopHost && !itemHost.endsWith(`.${shopHost}`) && !shopHost.endsWith(`.${itemHost}`)) return "candidate URL is outside the configured shop host";
  } catch {
    return "candidate or shop URL is invalid";
  }
  return null;
}

function chooseCategory(source: SourceRow, categories: CategoryRow[]): CategoryChoice | Review {
  const sameCountry = categories.filter((category) => category.countryId === source.shop.countryId);
  const explicit = sameCountry.find((category) => category.id === source.candidateCategoryId);
  if (explicit && (source.classificationScore ?? 0) >= 5) {
    return { id: explicit.id, canonicalSlug: explicit.canonicalCategory.slug, confidence: Math.min(98, 88 + (source.classificationScore ?? 0)), rationale: `provider classification ${source.classificationMethod ?? "RULE"} score ${source.classificationScore}` };
  }

  const haystack = normalizeText(`${source.candidateName ?? ""} ${metadataCategoryText(source.candidateMeta)} ${new URL(source.canonicalUrl).pathname}`);
  const ranked = sameCountry.map((category) => {
    const terms = new Set([
      category.name,
      category.slug.replaceAll("-", " "),
      ...stableJsonArray(category.meta?.keywords),
      ...stableJsonArray(category.meta?.aliases),
      ...(CATEGORY_RULES[category.canonicalCategory.slug] ?? []),
    ].map(normalizeText).filter((term) => term.length >= 2));
    let score = 0;
    let matched = "";
    for (const term of terms) {
      if (!` ${haystack} `.includes(` ${term} `)) continue;
      const weight = term.includes(" ") ? 5 : term.length >= 6 ? 4 : 3;
      if (weight > score) { score = weight; matched = term; }
    }
    if (category.parentId) score += 1;
    return { category, score, matched };
  }).sort((a, b) => b.score - a.score || a.category.canonicalCategory.slug.localeCompare(b.category.canonicalCategory.slug));

  const best = ranked[0];
  const next = ranked[1];
  const uncategorized = sameCountry.find((category) => category.canonicalCategory.slug === "uncategorized");
  if (!best || best.score < 4 || (next && next.score === best.score && next.category.canonicalCategory.slug !== best.category.canonicalCategory.slug)) {
    if (!uncategorized) return review(source, "country catalog has no uncategorized fallback");
    return {
      id: uncategorized.id,
      canonicalSlug: uncategorized.canonicalCategory.slug,
      confidence: 82,
      rationale: "deterministic country taxonomy fallback: uncategorized",
    };
  }
  return {
    id: best.category.id,
    canonicalSlug: best.category.canonicalCategory.slug,
    confidence: best.score >= 6 ? 92 : 88,
    rationale: `deterministic country taxonomy fallback matched “${best.matched}”`,
  };
}

function cleanCandidateBrand(raw: string | null, name: string): string | null {
  const explicit = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (explicit) return explicit.slice(0, 100);
  const first = name.match(/^([\p{L}][\p{L}\p{N}&'’.\-]{1,39})\b/u)?.[1]?.replace(/[.’]+$/g, "") ?? "";
  const normalized = normalizeText(first);
  if (!first || NON_BRAND_LEAD_WORDS.has(normalized)) return null;
  // An all-uppercase token is strong brand evidence (BRAC, PRAN, ACI). A
  // title-cased lead token is accepted only on multi-token retail labels;
  // commodity lead words above remain unbranded.
  if (/^[A-Z\d&'-]{2,40}$/.test(first) || (/^[A-Z][\p{L}\p{N}&'’-]{2,39}$/u.test(first) && name.trim().split(/\s+/).length >= 3)) {
    return first.slice(0, 100);
  }
  return null;
}

function chooseGenericProduct(source: SourceRow, category: CategoryChoice, categories: CategoryRow[], generics: GenericRow[]): GenericChoice | null {
  const categoryIdentityId = categories.find((item) => item.id === category.id)?.canonicalCategory.id;
  if (!categoryIdentityId) return null;
  const selected = chooseConcreteGeneric({
    name: `${source.candidateName ?? ""} ${source.candidateBrand ?? ""}`,
    providerType: extractProviderProductType(source.candidateMeta),
    categorySlug: category.canonicalSlug,
    categoryIdentityId,
    choices: generics.map((generic) => ({
      ...generic,
      keywords: stableJsonArray(generic.keywords),
      parentName: generic.parentId,
    })),
  });
  return selected ? { id: selected.id, name: selected.name, rationale: `concrete generic product: ${selected.name}` } : null;
}

function productFeatures(source: Pick<SourceRow, "candidateName" | "candidateBrand">, identity: IdentityChoice) {
  const haystack = ` ${normalizeText(`${source.candidateName ?? ""} ${source.candidateBrand ?? ""}`)} `;
  const variety = VARIETY_RULES.find((rule) => rule.terms.some((term) => haystack.includes(` ${normalizeText(term)} `)));
  return [
    source.candidateBrand
      ? { key: "brand", value: source.candidateBrand.trim(), normalizedValue: normalizeText(source.candidateBrand) }
      : null,
    identity.normalizedUnit
      ? { key: "weight", value: identity.normalizedUnit, normalizedValue: normalizeText(identity.normalizedUnit) }
      : null,
    variety
      ? { key: "variety", value: variety.value, normalizedValue: normalizeText(variety.value) }
      : null,
  ].filter((feature): feature is { key: string; value: string; normalizedValue: string } => Boolean(feature?.normalizedValue));
}

function stableMatchKey(identity: IdentityChoice, source: SourceRow): string {
  return exactCatalogMatchKey(identity, source.candidateName ?? "item");
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  const { db } = await import("../src/lib/db");
  const reviewer = await db.user.findFirst({
    where: options.reviewer
      ? { email: options.reviewer, active: true, role: { in: ["ADMIN", "SUPER_ADMIN"] } }
      : { active: true, role: "SUPER_ADMIN" },
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true },
  });
  if (options.apply && !reviewer) throw new Error("Apply requires an active SUPER_ADMIN (or --reviewer=<admin email>) to own the audit decision");

  const categories = await db.category.findMany({
    where: { status: "ACTIVE", ...(options.country ? { country: { slug: options.country } } : {}) },
    include: { canonicalCategory: { select: { id: true, slug: true } }, meta: { select: { keywords: true, aliases: true, brands: true, units: true } } },
  }) as CategoryRow[];
  const generics = await db.genericProduct.findMany({
    where: { active: true },
    select: { id: true, slug: true, name: true, keywords: true, categoryIdentityId: true, parentId: true },
  });
  const existingProducts = await db.product.findMany({
    where: { ...(options.country ? { country: { slug: options.country } } : {}) },
    select: { id: true, countryId: true, matchKey: true, canonicalProductId: true, category: { select: { canonicalCategoryId: true, canonicalCategory: { select: { slug: true } } } } },
  });
  const identityRows = await db.productIdentity.findMany({ select: { id: true, canonicalKey: true } });
  const productByCountryKey = new Map(existingProducts.map((product) => [`${product.countryId}:${product.matchKey}`, product]));
  const productByCountryIdentity = new Map(existingProducts.flatMap((product) => product.canonicalProductId
    ? [[`${product.countryId}:${product.canonicalProductId}`, product] as const]
    : []));
  const identityByKey = new Map(identityRows.map((identity) => [identity.canonicalKey, identity.id]));
  const virtualProducts = new Map<string, { canonicalKey: string; categorySlug: string }>();
  const reviews: Review[] = [];
  const totals = {
    scanned: 0, eligible: 0, createdProducts: 0, linkedExactProducts: 0,
    genericAssigned: 0, activatedSources: 0, priceSnapshots: 0, review: 0,
    existingMetaChecked: 0, existingMetaUpdated: 0,
  };
  const reviewReasons = new Map<string, number>();
  let cursor: string | undefined;

  while (totals.scanned < options.limit) {
    const take = Math.min(options.batchSize, options.limit - totals.scanned);
    const batch = await db.listingSource.findMany({
      where: {
        status: "PENDING",
        productId: null,
        listingId: null,
        ...(options.country ? { shop: { country: { slug: options.country } } } : {}),
      },
      orderBy: { id: "asc" },
      take,
      // Applying changes removes each processed source from this result set.
      // Always consume its first page so mutable pagination cannot skip rows.
      // Dry runs do not mutate the set, so they still need keyset pagination.
      ...(!options.apply && cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { shop: { include: { country: true, harvestDefinition: true } }, harvestAttempt: true },
    });
    if (!batch.length) break;
    cursor = batch.at(-1)!.id;
    totals.scanned += batch.length;

    const decisions: Decision[] = [];
    for (const source of batch) {
      const cleanedName = cleanCandidateName(source.candidateName, source.canonicalUrl);
      // Keep ListingSource as the immutable provider capture for auditability.
      // Matching and catalog labels may use a cleaned view, but never overwrite
      // the raw candidateName stored by the scraper.
      const normalizedSource = cleanedName
        ? { ...source, candidateName: cleanedName, candidateBrand: cleanCandidateBrand(source.candidateBrand, cleanedName) }
        : source;
      let rejected = validSource(normalizedSource);
      const identity = rejected ? null : identityFor(normalizedSource);
      if (!rejected && identity && "reason" in identity) rejected = identity.reason;
      const category = rejected ? null : chooseCategory(normalizedSource, categories);
      if (!rejected && category && "reason" in category) rejected = category.reason;
      if (!rejected && identity && !("reason" in identity) && category && !("reason" in category)) {
        const confidence = Math.min(identity.confidence, category.confidence);
        if (confidence < options.minConfidence) rejected = `confidence ${confidence} below threshold ${options.minConfidence}`;
      }
      if (rejected || !identity || "reason" in identity || !category || "reason" in category) {
        const item = review(source, rejected ?? "unresolved candidate");
        reviews.push(item);
        reviewReasons.set(item.reason, (reviewReasons.get(item.reason) ?? 0) + 1);
        totals.review += 1;
        continue;
      }

      const matchKey = stableMatchKey(identity, normalizedSource);
      const generic = chooseGenericProduct(normalizedSource, category, categories, generics);
      if (!generic) {
        const item = review(source, "no concrete generic product could be assigned");
        reviews.push(item); totals.review += 1; reviewReasons.set(item.reason, (reviewReasons.get(item.reason) ?? 0) + 1); continue;
      }
      const countryKey = `${source.shop.countryId}:${matchKey}`;
      const identityId = identityByKey.get(identity.canonicalKey);
      const identityCountryKey = `${source.shop.countryId}:${identity.canonicalKey}`;
      const knownByMatchKey = productByCountryKey.get(countryKey);
      const knownByIdentity = identityId ? productByCountryIdentity.get(`${source.shop.countryId}:${identityId}`) : undefined;
      if (knownByMatchKey && knownByIdentity && knownByMatchKey.id !== knownByIdentity.id) {
        const item = review(source, "country catalog already contains conflicting product rows for this global identity");
        reviews.push(item); totals.review += 1; reviewReasons.set(item.reason, (reviewReasons.get(item.reason) ?? 0) + 1); continue;
      }
      const knownProduct = knownByIdentity ?? knownByMatchKey;
      const virtualProduct = virtualProducts.get(identityCountryKey);
      if (knownProduct?.canonicalProductId && knownProduct.canonicalProductId !== identityByKey.get(identity.canonicalKey)) {
        const item = review(source, "existing country product has a conflicting cross-country identity");
        reviews.push(item); totals.review += 1; reviewReasons.set(item.reason, (reviewReasons.get(item.reason) ?? 0) + 1); continue;
      }
      const action: Decision["action"] = knownProduct || virtualProduct ? "LINK_EXACT_PRODUCT" : "CREATE_PRODUCT";
      const decision: Decision = {
        source,
        normalizedName: normalizedSource.candidateName!.trim(),
        normalizedBrand: normalizedSource.candidateBrand?.trim() || null,
        category, identity, generic, matchKey,
        confidence: Math.min(identity.confidence, category.confidence),
        action,
        rationale: `${identity.rationale}; ${category.rationale}`,
      };
      totals.eligible += 1;
      if (action === "CREATE_PRODUCT") totals.createdProducts += 1; else totals.linkedExactProducts += 1;
      totals.genericAssigned += 1;
      virtualProducts.set(identityCountryKey, { canonicalKey: identity.canonicalKey, categorySlug: category.canonicalSlug });
      decisions.push(decision);
    }
    if (options.apply && decisions.length) {
      // Source classification is independent per raw item. Bounded parallel
      // writes keep a large crawl fast without exhausting PostgreSQL clients.
      for (let offset = 0; offset < decisions.length; offset += 8) {
        await Promise.all(decisions.slice(offset, offset + 8).map((decision) => applyDecision(db, decision, reviewer!.id)));
        totals.activatedSources += Math.min(8, decisions.length - offset);
        totals.priceSnapshots += Math.min(8, decisions.length - offset);
      }
    }
    console.log(`${options.apply ? "apply" : "dry-run"}: scanned ${totals.scanned}, eligible ${totals.eligible}, review ${totals.review}`);
  }

  // Older approved rows predate the generic/facet layer. Reclassify them in
  // place without changing their raw source text, exact Product, Listing, or
  // provider price history.
  const existingSources = await db.listingSource.findMany({
    where: {
      status: "ACTIVE",
      productId: { not: null },
      harvestAttemptId: { not: null },
      ...(options.country ? { shop: { country: { slug: options.country } } } : {}),
    },
    orderBy: { id: "asc" },
    take: options.limit,
    include: {
      shop: { include: { country: true, harvestDefinition: true } },
      harvestAttempt: true,
      product: {
        select: {
          id: true, categoryId: true, canonicalProductId: true, brand: true,
          canonicalProduct: {
            select: {
              genericProductId: true,
              canonicalBrand: true,
              genericProduct: { select: { categoryIdentityId: true } },
              features: { select: { key: true, normalizedValue: true } },
            },
          },
        },
      },
    },
  });
  for (const source of existingSources) {
    totals.existingMetaChecked += 1;
    if (!source.product?.canonicalProductId) continue;
    const cleanedName = cleanCandidateName(source.candidateName, source.canonicalUrl);
    if (!cleanedName) continue;
    const normalizedSource = {
      ...source,
      candidateName: cleanedName,
      candidateBrand: cleanCandidateBrand(source.candidateBrand, cleanedName),
    } as SourceRow;
    if (validSource(normalizedSource)) continue;
    const identity = identityFor(normalizedSource);
    const category = chooseCategory(normalizedSource, categories);
    if ("reason" in identity || "reason" in category) continue;
    const generic = chooseGenericProduct(normalizedSource, category, categories, generics);
    if (!generic) continue;
    const features = productFeatures(normalizedSource, identity);
    const existingFeatureKeys = new Set((source.product.canonicalProduct?.features ?? []).map((feature) => `${feature.key}:${feature.normalizedValue}`));
    const newFeatures = features.filter((feature) => !existingFeatureKeys.has(`${feature.key}:${feature.normalizedValue}`));
    const selectedCategoryIdentityId = categories.find((item) => item.id === category.id)?.canonicalCategory.id ?? null;
    const existingGenericCategory = source.product.canonicalProduct?.genericProduct?.categoryIdentityId ?? null;
    const needsGeneric = Boolean(
      (generic && !source.product.canonicalProduct?.genericProductId)
      || (source.product.canonicalProduct?.genericProductId && existingGenericCategory !== selectedCategoryIdentityId)
    );
    const needsCategory = source.product.categoryId !== category.id;
    const needsFeatures = newFeatures.length > 0;
    const needsProductBrand = Boolean(normalizedSource.candidateBrand && !source.product.brand);
    const needsIdentityBrand = Boolean(normalizedSource.candidateBrand && !source.product.canonicalProduct?.canonicalBrand);
    if (!needsGeneric && !needsCategory && !needsFeatures && !needsProductBrand && !needsIdentityBrand) continue;
    totals.existingMetaUpdated += 1;
    if (!options.apply) continue;
    await db.$transaction(async (tx) => {
      if (needsGeneric) {
        await tx.productIdentity.updateMany({
          where: { id: source.product!.canonicalProductId! },
          data: { genericProductId: generic.id },
        });
      }
      if (needsIdentityBrand) {
        await tx.productIdentity.updateMany({
          where: { id: source.product!.canonicalProductId!, canonicalBrand: null },
          data: { canonicalBrand: normalizedSource.candidateBrand },
        });
      }
      if (needsCategory || needsProductBrand) {
        await tx.product.update({
          where: { id: source.product!.id },
          data: {
            ...(needsCategory ? { categoryId: category.id } : {}),
            ...(needsProductBrand ? { brand: normalizedSource.candidateBrand } : {}),
          },
        });
      }
      if (newFeatures.length) {
        await tx.productFeature.createMany({
          data: newFeatures.map((feature) => ({
            productIdentityId: source.product!.canonicalProductId!, ...feature,
            source: "PROVIDER", confidence: Math.min(identity.confidence, category.confidence) / 100,
          })),
          skipDuplicates: true,
        });
      }
    });
  }

  console.log(JSON.stringify({
    mode: options.apply ? "APPLY" : "DRY_RUN",
    country: options.country ?? "all",
    minConfidence: options.minConfidence,
    reviewer: reviewer?.email ?? null,
    totals,
    reviewReasons: [...reviewReasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([reason, count]) => ({ reason, count })),
    reviewSample: reviews.slice(0, 25),
  }, null, 2));
  if (!options.apply) console.log("No rows changed. Re-run with --apply after reviewing this report.");
}

async function applyDecision(db: Awaited<typeof import("../src/lib/db")>["db"], decision: Decision, reviewerId: string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await applyDecisionOnce(db, decision, reviewerId);
      return;
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "P2002" || attempt === 3) throw error;
      // Concurrent exact items can race on the global identity upsert. A
      // short retry lets the winner commit before this transaction resolves
      // the same identity and preserves bounded parallel classification.
      await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
    }
  }
}

async function applyDecisionOnce(db: Awaited<typeof import("../src/lib/db")>["db"], decision: Decision, reviewerId: string): Promise<void> {
  const { source, normalizedName, normalizedBrand, identity, category, generic, matchKey } = decision;
  await db.$transaction(async (tx) => {
    const fresh = await tx.listingSource.findUnique({ where: { id: source.id } });
    if (!fresh || fresh.status !== "PENDING" || fresh.productId || fresh.listingId) return;
    const canonical = await tx.productIdentity.upsert({
      where: { canonicalKey: identity.canonicalKey },
      create: {
        canonicalKey: identity.canonicalKey,
        canonicalName: normalizedName,
        canonicalBrand: normalizedBrand,
        canonicalUnit: identity.normalizedUnit ?? source.candidateUnit,
            genericProductId: generic.id,
        countryId: null,
        mergeStatus: "CONFIRMED",
        mergeMethod: "RULE",
        confidence: decision.confidence / 100,
        reviewedById: reviewerId,
        reviewedAt: new Date(),
      },
      update: {},
    });
    if (generic) {
      await tx.productIdentity.updateMany({ where: { id: canonical.id, genericProductId: null }, data: { genericProductId: generic.id } });
    }
    const features = productFeatures({ candidateName: normalizedName, candidateBrand: normalizedBrand }, identity);
    if (features.length) {
      await tx.productFeature.createMany({
        data: features.map((feature) => ({ productIdentityId: canonical.id, ...feature, source: "PROVIDER", confidence: decision.confidence / 100 })),
        skipDuplicates: true,
      });
    }
    const [productByIdentity, productByMatchKey] = await Promise.all([
      tx.product.findUnique({ where: { countryId_canonicalProductId: { countryId: source.shop.countryId, canonicalProductId: canonical.id } } }),
      tx.product.findUnique({ where: { countryId_matchKey: { countryId: source.shop.countryId, matchKey } } }),
    ]);
    if (productByIdentity && productByMatchKey && productByIdentity.id !== productByMatchKey.id) throw new Error(`Duplicate country product conflict for source ${source.id}`);
    const currentProduct = productByIdentity ?? productByMatchKey;
    if (currentProduct?.canonicalProductId && currentProduct.canonicalProductId !== canonical.id) throw new Error(`Product identity conflict for source ${source.id}`);
    const productSlug = exactCatalogSlug(source.shop.countryId, matchKey, normalizedName);
    const product = currentProduct ?? await tx.product.create({
      data: {
        canonicalProductId: canonical.id,
        countryId: source.shop.countryId,
        categoryId: category.id,
        slug: productSlug,
        name: normalizedName,
        brand: normalizedBrand,
        unit: identity.normalizedUnit ?? source.candidateUnit ?? "",
        description: "Approved from verified provider catalog inventory.",
        imageUrl: source.candidateImageUrl,
        matchKey,
        origin: "PROVIDER",
        status: "ACTIVE",
      },
    });
    if (!currentProduct?.canonicalProductId) await tx.product.update({ where: { id: product.id }, data: { canonicalProductId: canonical.id, status: "ACTIVE" } });
    const listing = await tx.listing.upsert({
      where: { shopId_matchKey: { shopId: source.shopId, matchKey } },
      create: {
        productId: product.id,
        shopId: source.shopId,
        matchKey,
        shopProductName: normalizedName,
        url: source.kind === "DETAIL_PAGE" ? source.canonicalUrl : null,
        imageUrl: source.candidateImageUrl,
        inStock: source.candidateInStock!,
        status: "ACTIVE",
      },
      update: { productId: product.id, status: "ACTIVE", lastSeenAt: source.lastSeenAt, inStock: source.candidateInStock! },
    });
    const primary = source.kind === "DETAIL_PAGE" && !await tx.listingSource.findFirst({ where: { listingId: listing.id, isPrimary: true, status: "ACTIVE", NOT: { id: source.id } }, select: { id: true } });
    const recordedAt = new Date(source.lastSeenAt);
    recordedAt.setUTCHours(0, 0, 0, 0);
    // This promotes an already-observed provider value into the same daily
    // snapshot contract used by future worker refreshes. Approval itself is
    // not a price-change event, so it deliberately creates no proof/change log.
    const existingPrice = await tx.priceRecord.findUnique({
      where: { listingId_recordedAt: { listingId: listing.id, recordedAt } },
    });
    if (source.candidateInStock === true && (!existingPrice || source.candidatePrice! < existingPrice.price)) {
      await tx.priceRecord.upsert({
        where: { listingId_recordedAt: { listingId: listing.id, recordedAt } },
        create: {
          listingId: listing.id,
          price: source.candidatePrice!,
          inStock: source.candidateInStock!,
          recordedAt,
          source: "SYNC",
          syncRunId: source.harvestAttempt?.syncRunId ?? null,
          harvestAttemptId: source.harvestAttemptId,
        },
        update: {
          price: source.candidatePrice!,
          inStock: source.candidateInStock!,
          source: "SYNC",
          syncRunId: source.harvestAttempt?.syncRunId ?? null,
          harvestAttemptId: source.harvestAttemptId,
        },
      });
    } else if (source.candidateInStock === false) {
      // Keep the out-of-stock offer in ListingSourceObservation, but do not
      // publish its possibly stale/placeholder amount as a supplier price.
      await tx.priceRecord.deleteMany({ where: { listingId: listing.id, recordedAt, source: "SYNC" } });
    }
    await tx.listingSource.update({
      where: { id: source.id },
      data: {
        productId: product.id,
        listingId: listing.id,
        status: "ACTIVE",
        decision: decision.action === "CREATE_PRODUCT" ? "CLASSIFY_CREATE_PRODUCT" : "CLASSIFY_LINK_EXACT_PRODUCT",
        isPrimary: Boolean(primary),
        classificationScore: decision.confidence,
        classificationMethod: "AUTO_RULE_COUNTRY_CATALOG",
        reviewNote: `Auto-approved (${decision.confidence}%): ${decision.rationale}`.slice(0, 500),
        reviewedById: reviewerId,
        reviewedAt: new Date(),
      },
    });
    if (primary) await tx.listing.update({ where: { id: listing.id }, data: { url: source.canonicalUrl } });
  }, { timeout: 20_000 });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
