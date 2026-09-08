import { createHash } from "node:crypto";
import { config as loadEnv } from "dotenv";
import type { Prisma } from "@prisma/client";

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
  canonicalCategory: { slug: string };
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

type IdentityChoice = {
  canonicalKey: string;
  fingerprint: string;
  normalizedUnit: string | null;
  confidence: number;
  rationale: string;
};

type Decision = {
  source: SourceRow;
  category: CategoryChoice;
  identity: IdentityChoice;
  matchKey: string;
  confidence: number;
  action: "CREATE_PRODUCT" | "MERGE_PRODUCT";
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
  "bread-bakery": ["bread", "bun", "toast", "cake", "rusk", "bakery"],
  "pantry-staples": ["sugar", "salt", "noodle", "vermicelli", "semai", "spice", "turmeric", "masala", "honey"],
  "tea-coffee": ["tea", "coffee", "nescafe", "latte"],
  "soft-drinks-juice": ["juice", "soft drink", "cola", "soda", "sprite", "fanta", "coke", "beverage"],
  "laundry-cleaning": ["detergent", "washing powder", "cleaner", "dishwash", "harpic", "bleach", "laundry"],
  "personal-care": ["soap", "shampoo", "conditioner", "face wash", "lotion", "toothpaste", "deodorant", "cosmetic", "foundation", "lip balm", "nail enamel"],
  "baby-food": ["baby food", "infant formula", "cerelac"],
  "poultry-feed": ["poultry feed", "chicken feed", "bird feed"],
};

const CHALLENGE = /(?:captcha|access denied|verify you are human|cloudflare attention required)/i;
const MEASURE = /(\d+(?:\.\d+)?)\s*(kg|kilograms?|g|gm|grams?|l|ltr|lit(?:er|re)s?|ml|millilit(?:er|re)s?|pcs?|pieces?|each)\b/gi;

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

function compactNumber(value: number): string {
  return Number(value.toFixed(3)).toString();
}

function normalizeMeasure(value: string): string | null {
  const matches = [...value.matchAll(new RegExp(MEASURE.source, "gi"))];
  if (!matches.length) return /\b(?:each|piece|pc|pcs)\b/i.test(value) ? "1pcs" : null;
  const last = matches.at(-1)!;
  const amount = Number(last[1]);
  const unit = last[2].toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (unit === "kg" || unit.startsWith("kilogram")) return `${compactNumber(amount * 1_000)}g`;
  if (["g", "gm"].includes(unit) || unit.startsWith("gram")) return `${compactNumber(amount)}g`;
  if (unit === "l" || unit === "ltr" || unit.startsWith("lit")) return `${compactNumber(amount * 1_000)}ml`;
  if (unit === "ml" || unit.startsWith("millilit")) return `${compactNumber(amount)}ml`;
  return `${compactNumber(amount)}pcs`;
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

function gtinChecksumValid(value: string): boolean {
  if (![8, 12, 13, 14].includes(value.length)) return false;
  const digits = [...value].map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

function extractGtin(raw: string | null): string | null {
  const candidates = new Set<string>();
  walkMetadata(metadataObject(raw), (key, value) => {
    if (!/^(?:gtin|gtin8|gtin12|gtin13|gtin14|ean|upc|barcode)$/i.test(key)) return;
    if (typeof value === "string" || typeof value === "number") candidates.add(String(value).replace(/\D/g, ""));
  });
  return [...candidates].filter(gtinChecksumValid).sort()[0] ?? null;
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
  const gtin = extractGtin(source.candidateMeta);
  const normalizedUnit = normalizeMeasure(`${name} ${source.candidateUnit ?? ""}`);
  const strippedName = normalizeText(name.replace(new RegExp(MEASURE.source, "gi"), " "));
  if (!strippedName || strippedName.split(" ").length < 1) return review(source, "name has no stable product tokens");
  const brand = normalizeText(source.candidateBrand ?? "");
  const titled = brand && !strippedName.includes(brand) ? `${brand} ${strippedName}` : strippedName;
  const fingerprint = `${titled}|${normalizedUnit ?? "unit-unknown"}`;
  if (gtin) return { canonicalKey: `gtin:${gtin}`, fingerprint, normalizedUnit, confidence: 99, rationale: `verified GTIN ${gtin}` };
  const digest = createHash("sha256").update(fingerprint).digest("hex");
  const confidence = normalizedUnit ? (brand ? 94 : 90) : (brand ? 86 : 82);
  return {
    canonicalKey: `product:v2:${digest}`,
    fingerprint,
    normalizedUnit,
    confidence,
    rationale: `exact normalized name${normalizedUnit ? ` and base unit ${normalizedUnit}` : "; unit unavailable"}`,
  };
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
      if (!haystack.includes(term)) continue;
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

function stableMatchKey(identity: IdentityChoice, source: SourceRow): string {
  const readable = normalizeText(source.candidateName ?? "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
  const digest = createHash("sha256").update(identity.canonicalKey).digest("hex").slice(0, 16);
  return `${readable || "item"}-${digest}`;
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
    include: { canonicalCategory: { select: { slug: true } }, meta: { select: { keywords: true, aliases: true, brands: true, units: true } } },
  }) as CategoryRow[];
  const existingProducts = await db.product.findMany({
    where: { ...(options.country ? { country: { slug: options.country } } : {}) },
    select: { id: true, countryId: true, matchKey: true, canonicalProductId: true, category: { select: { canonicalCategoryId: true, canonicalCategory: { select: { slug: true } } } } },
  });
  const identityRows = await db.productIdentity.findMany({ select: { id: true, canonicalKey: true } });
  const productByCountryKey = new Map(existingProducts.map((product) => [`${product.countryId}:${product.matchKey}`, product]));
  const identityByKey = new Map(identityRows.map((identity) => [identity.canonicalKey, identity.id]));
  const virtualProducts = new Map<string, { canonicalKey: string; categorySlug: string }>();
  const reviews: Review[] = [];
  const totals = { scanned: 0, eligible: 0, createdProducts: 0, mergedProducts: 0, activatedSources: 0, priceSnapshots: 0, review: 0 };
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

    for (const source of batch) {
      const cleanedName = cleanCandidateName(source.candidateName, source.canonicalUrl);
      if (cleanedName) source.candidateName = cleanedName;
      let rejected = validSource(source);
      const identity = rejected ? null : identityFor(source);
      if (!rejected && identity && "reason" in identity) rejected = identity.reason;
      const category = rejected ? null : chooseCategory(source, categories);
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

      const matchKey = stableMatchKey(identity, source);
      const countryKey = `${source.shop.countryId}:${matchKey}`;
      const knownProduct = productByCountryKey.get(countryKey);
      const virtualProduct = virtualProducts.get(countryKey);
      if (knownProduct?.canonicalProductId && knownProduct.canonicalProductId !== identityByKey.get(identity.canonicalKey)) {
        const item = review(source, "existing country product has a conflicting cross-country identity");
        reviews.push(item); totals.review += 1; reviewReasons.set(item.reason, (reviewReasons.get(item.reason) ?? 0) + 1); continue;
      }
      const action: Decision["action"] = knownProduct || virtualProduct ? "MERGE_PRODUCT" : "CREATE_PRODUCT";
      const decision: Decision = {
        source, category, identity, matchKey,
        confidence: Math.min(identity.confidence, category.confidence),
        action,
        rationale: `${identity.rationale}; ${category.rationale}`,
      };
      totals.eligible += 1;
      if (action === "CREATE_PRODUCT") totals.createdProducts += 1; else totals.mergedProducts += 1;
      virtualProducts.set(countryKey, { canonicalKey: identity.canonicalKey, categorySlug: category.canonicalSlug });
      if (options.apply) {
        await applyDecision(db, decision, reviewer!.id);
        totals.activatedSources += 1;
        totals.priceSnapshots += 1;
      }
    }
    console.log(`${options.apply ? "apply" : "dry-run"}: scanned ${totals.scanned}, eligible ${totals.eligible}, review ${totals.review}`);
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
  const { source, identity, category, matchKey } = decision;
  await db.$transaction(async (tx) => {
    const fresh = await tx.listingSource.findUnique({ where: { id: source.id } });
    if (!fresh || fresh.status !== "PENDING" || fresh.productId || fresh.listingId) return;
    const canonical = await tx.productIdentity.upsert({
      where: { canonicalKey: identity.canonicalKey },
      create: {
        canonicalKey: identity.canonicalKey,
        canonicalName: source.candidateName!.trim(),
        canonicalBrand: source.candidateBrand,
        canonicalUnit: identity.normalizedUnit ?? source.candidateUnit,
        countryId: null,
        mergeStatus: "CONFIRMED",
        mergeMethod: "RULE",
        confidence: decision.confidence / 100,
        reviewedById: reviewerId,
        reviewedAt: new Date(),
      },
      update: {},
    });
    const currentProduct = await tx.product.findUnique({ where: { countryId_matchKey: { countryId: source.shop.countryId, matchKey } } });
    if (currentProduct?.canonicalProductId && currentProduct.canonicalProductId !== canonical.id) throw new Error(`Product identity conflict for source ${source.id}`);
    const slugSuffix = createHash("sha256").update(`${source.shop.countryId}:${matchKey}`).digest("hex").slice(0, 16);
    const productSlug = `${normalizeText(source.candidateName!).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 38) || "item"}-${slugSuffix}`;
    const product = currentProduct ?? await tx.product.create({
      data: {
        canonicalProductId: canonical.id,
        countryId: source.shop.countryId,
        categoryId: category.id,
        slug: productSlug,
        name: source.candidateName!.trim(),
        brand: source.candidateBrand,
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
        shopProductName: source.candidateName,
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
    await tx.listingSource.update({
      where: { id: source.id },
      data: {
        productId: product.id,
        listingId: listing.id,
        status: "ACTIVE",
        decision: decision.action === "CREATE_PRODUCT" ? "CREATE_PRODUCT" : "MERGE_LISTING",
        isPrimary: Boolean(primary),
        classificationScore: decision.confidence,
        classificationMethod: "AUTO_RULE_COUNTRY_CATALOG",
        reviewNote: `Auto-approved (${decision.confidence}%): ${decision.rationale}`.slice(0, 500),
        candidateName: source.candidateName,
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
