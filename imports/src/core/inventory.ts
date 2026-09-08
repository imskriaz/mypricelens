import { createHash } from "node:crypto";
import { assertPublicUrl } from "../scraper";
import type { HarvestedItem } from "./types";
import { withImportLease, type ImportLease } from "../lease";

const TRACKING_PARAMS = new Set(["fbclid", "gclid", "mc_cid", "mc_eid", "ref", "ref_", "spm", "scm", "mp", "search"]);

export function canonicalizeInventoryUrl(raw: string): string {
  const url = new URL(raw);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error("Enter a valid public product link");
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith("utm_") || TRACKING_PARAMS.has(key.toLowerCase())) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  if ((url.protocol === "https:" && url.port === "443") || (url.protocol === "http:" && url.port === "80")) url.port = "";
  return url.toString();
}

export async function validatePublicInventoryUrl(raw: string): Promise<string> {
  await assertPublicUrl(raw);
  return canonicalizeInventoryUrl(raw);
}

export function inventorySourceKey(shopId: string, canonicalUrl: string, locatorHash = ""): string {
  return createHash("sha256").update(`${shopId}:${canonicalUrl}:${locatorHash}`).digest("hex");
}

export async function persistListingSource(input: {
  shopId: string;
  listingId?: string | null;
  productId?: string | null;
  item: HarvestedItem;
  status: "ACTIVE" | "PENDING";
  origin: "DISCOVERED" | "USER" | "ADMIN" | "SEED";
  submittedById?: string | null;
  kind?: "DETAIL_PAGE" | "LIST_PAGE" | "CATEGORY_PAGE" | "API_ENDPOINT";
  locatorType?: string | null;
  itemLocator?: string | null;
  isPrimary?: boolean;
  harvestAttemptId?: string | null;
  classification?: { categoryId: string | null; score: number | null; method: string; llmSuggestion?: string | null };
  lease?: ImportLease;
}) {
  if (!input.item.url) return null;
  const itemUrl = input.item.url;
  const canonicalUrl = canonicalizeInventoryUrl(itemUrl);
  const locatorHash = input.itemLocator
    ? createHash("sha256").update(input.itemLocator).digest("hex")
    : "";
  const sourceKey = inventorySourceKey(input.shopId, canonicalUrl, locatorHash);
  return withImportLease(input.lease, async (tx) => {
  if (input.listingId && input.isPrimary) {
    await tx.listingSource.updateMany({ where: { listingId: input.listingId, isPrimary: true, NOT: { sourceKey } }, data: { isPrimary: false } });
  }
  return tx.listingSource.upsert({
    where: { sourceKey },
    create: {
      shopId: input.shopId,
      listingId: input.listingId,
      productId: input.productId,
      url: itemUrl,
      canonicalUrl,
      sourceKey,
      kind: input.kind ?? "DETAIL_PAGE",
      locatorType: input.locatorType,
      itemLocator: input.itemLocator,
      locatorHash,
      isPrimary: Boolean(input.isPrimary),
      status: input.status,
      origin: input.origin,
      candidateName: input.item.shopProductName,
      candidateUnit: input.item.unit,
      candidateBrand: input.item.brand,
      candidateImageUrl: input.item.imageUrl,
      candidatePrice: input.item.price,
      candidateInStock: input.item.inStock,
      candidateMeta: input.item.rawMeta ? JSON.stringify(input.item.rawMeta).slice(0, 50_000) : null,
      submittedById: input.submittedById,
      harvestAttemptId: input.harvestAttemptId,
      candidateCategoryId: input.classification?.categoryId,
      classificationScore: input.classification?.score,
      classificationMethod: input.classification?.method,
      llmSuggestion: input.classification?.llmSuggestion,
      lastSeenAt: new Date(),
    },
    update: {
      listingId: input.listingId ?? undefined,
      productId: input.productId ?? undefined,
      url: itemUrl,
      kind: input.kind ?? undefined,
      locatorType: input.locatorType ?? undefined,
      itemLocator: input.itemLocator ?? undefined,
      isPrimary: input.isPrimary ?? undefined,
      candidateName: input.item.shopProductName,
      candidateUnit: input.item.unit,
      candidateBrand: input.item.brand,
      candidateImageUrl: input.item.imageUrl,
      candidatePrice: input.item.price,
      candidateInStock: input.item.inStock,
      candidateMeta: input.item.rawMeta ? JSON.stringify(input.item.rawMeta).slice(0, 50_000) : undefined,
      lastSeenAt: new Date(),
      lastFetchStatus: "SUCCESS",
      lastFetchedAt: new Date(),
      harvestAttemptId: input.harvestAttemptId ?? undefined,
      candidateCategoryId: input.classification?.categoryId ?? undefined,
      classificationScore: input.classification?.score ?? undefined,
      classificationMethod: input.classification?.method ?? undefined,
      llmSuggestion: input.classification?.llmSuggestion ?? undefined,
    },
  });
  });
}
