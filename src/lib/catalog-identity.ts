import { createHash } from "node:crypto";

const MEASURE_SOURCE = String.raw`(\d+(?:\.\d+)?)\s*(kg|kilograms?|g|gm|grams?|l|ltr|lit(?:er|re)s?|ml|millilit(?:er|re)s?|pcs?|pieces?|each)\b`;

export type ExactCatalogIdentity = {
  canonicalKey: string;
  fingerprint: string;
  normalizedUnit: string | null;
  confidence: number;
  rationale: string;
};

export function normalizeCatalogText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("en")
    .replace(/[’'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactNumber(value: number): string {
  return Number(value.toFixed(3)).toString();
}

export function normalizeCatalogMeasure(value: string): string | null {
  const matches = [...value.matchAll(new RegExp(MEASURE_SOURCE, "gi"))];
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

function metadataObject(raw: string | null | undefined): unknown {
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

export function extractCatalogGtin(raw: string | null | undefined): string | null {
  const candidates = new Set<string>();
  walkMetadata(metadataObject(raw), (key, value) => {
    if (!/^(?:gtin|gtin8|gtin12|gtin13|gtin14|ean|upc|barcode)$/i.test(key)) return;
    if (typeof value === "string" || typeof value === "number") candidates.add(String(value).replace(/\D/g, ""));
  });
  return [...candidates].filter(gtinChecksumValid).sort()[0] ?? null;
}

/**
 * Country-neutral identity for one exact sellable product. Raw shop records
 * never use this as their audit key; they merely link to it. Consequently the
 * same branded item/pack can compare across shops and countries while each
 * provider capture remains intact.
 */
export function deriveExactCatalogIdentity(input: {
  name: string;
  unit?: string | null;
  brand?: string | null;
  candidateMeta?: string | null;
}): ExactCatalogIdentity {
  const name = input.name.trim();
  if (!name) throw new Error("Exact product name is required");
  const normalizedUnit = normalizeCatalogMeasure(`${name} ${input.unit ?? ""}`);
  const compactName = normalizeCatalogText(name).replace(/[^\p{L}\p{N}]+/gu, "");
  if (!compactName) throw new Error("Exact product name has no stable identity tokens");
  // Provider brand fields are descriptive facets, not identity inputs. Shops
  // frequently send a legal vendor in one feed and the consumer brand in
  // another, even though the exact displayed product and pack are identical.
  const fingerprint = `${compactName}|${normalizedUnit ?? "unit-unknown"}`;
  const gtin = extractCatalogGtin(input.candidateMeta);
  return {
    canonicalKey: `product:v3:${createHash("md5").update(fingerprint).digest("hex")}`,
    fingerprint,
    normalizedUnit,
    confidence: normalizedUnit ? 94 : 86,
    rationale: `exact normalized name${normalizedUnit ? ` and base unit ${normalizedUnit}` : "; unit unavailable"}${gtin ? "; checksum-valid barcode retained as evidence" : ""}`,
  };
}

export function exactCatalogMatchKey(identity: Pick<ExactCatalogIdentity, "canonicalKey">, name: string): string {
  const readable = normalizeCatalogText(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
  const digest = createHash("sha256").update(identity.canonicalKey).digest("hex").slice(0, 16);
  return `${readable || "item"}-${digest}`;
}

export function exactCatalogSlug(countryId: string, matchKey: string, name: string): string {
  const suffix = createHash("sha256").update(`${countryId}:${matchKey}`).digest("hex").slice(0, 16);
  const readable = normalizeCatalogText(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 38);
  return `${readable || "item"}-${suffix}`;
}
