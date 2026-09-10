import { NextRequest, NextResponse } from "next/server";
import { canManageCountry, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { enqueueImportJob } from "@/lib/import-queue";
import { invalidateMarketCache } from "@/lib/market";
import { deriveExactCatalogIdentity, exactCatalogMatchKey, exactCatalogSlug } from "@/lib/catalog-identity";

const SOURCE_KINDS = new Set(["DETAIL_PAGE", "LIST_PAGE", "CATEGORY_PAGE", "API_ENDPOINT"]);
const FACET_KEYS = ["brand", "variety", "weight"] as const;

type FacetKey = (typeof FACET_KEYS)[number];

function facetValue(body: unknown, key: FacetKey, fallback: string | null): string | null {
  const facets = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const value = facets[key] == null ? fallback : String(facets[key]);
  const trimmed = value?.trim().slice(0, 120) ?? "";
  return trimmed || null;
}

function normalizeFacet(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const source = await db.listingSource.findUnique({
    where: { id },
    include: {
      shop: { select: { id: true, countryId: true } },
      product: { include: { canonicalProduct: true } },
      harvestAttempt: { select: { id: true, shopId: true, status: true, syncRunId: true } },
    },
  });
  if (!source) return NextResponse.json({ error: "Inventory link not found" }, { status: 404 });
  if (!await canManageCountry(admin, source.shop.countryId)) return NextResponse.json({ error: "This link is outside your country scope" }, { status: 403 });

  if (body.action === "setPrimary") {
    if (source.status !== "ACTIVE" || !source.listingId || source.kind !== "DETAIL_PAGE") return NextResponse.json({ error: "Only an active product-page link can be primary" }, { status: 409 });
    await db.$transaction(async (tx) => {
      await tx.listingSource.updateMany({ where: { listingId: source.listingId, isPrimary: true }, data: { isPrimary: false } });
      await tx.listingSource.update({ where: { id }, data: { isPrimary: true, reviewedById: admin.id, reviewedAt: new Date() } });
      await tx.listing.update({ where: { id: source.listingId! }, data: { url: source.canonicalUrl } });
    });
    invalidateMarketCache();
    return NextResponse.json({ ok: true, status: "ACTIVE", isPrimary: true });
  }

  if (body.action === "reject") {
    if (source.status !== "PENDING") return NextResponse.json({ error: "Only pending raw items can be rejected" }, { status: 409 });
    await db.listingSource.update({
      where: { id },
      data: {
        status: "REJECTED",
        decision: "REJECT",
        reviewNote: String(body.reviewNote ?? "Rejected during raw-item classification").slice(0, 500),
        reviewedById: admin.id,
        reviewedAt: new Date(),
      },
    });
    return NextResponse.json({ ok: true, status: "REJECTED" });
  }

  const action = String(body.action ?? "");
  if (action === "merge") {
    return NextResponse.json({ error: "Raw shop items are classified, not merged. Choose category, generic product, and facets instead." }, { status: 409 });
  }
  // approve/createProduct remain request-compatible aliases for older clients,
  // but all three actions use the same non-merging classification path.
  if (!["classify", "approve", "createProduct"].includes(action)) {
    return NextResponse.json({ error: "Choose classify or reject" }, { status: 400 });
  }
  if (!["PENDING", "ACTIVE"].includes(source.status)) return NextResponse.json({ error: "Only pending or published raw items can be classified" }, { status: 409 });

  const exactName = String(source.candidateName ?? source.product?.name ?? body.name ?? "").trim().slice(0, 200);
  if (!exactName) return NextResponse.json({ error: "The raw item has no exact shop name" }, { status: 400 });
  if (source.candidatePrice != null && (!Number.isFinite(source.candidatePrice) || source.candidatePrice <= 0 || source.candidatePrice > 100_000_000)) {
    return NextResponse.json({ error: "The captured price is invalid; refresh or reject this raw item before publishing" }, { status: 409 });
  }

  const categoryId = String(body.categoryId ?? source.candidateCategoryId ?? source.product?.categoryId ?? "").trim();
  const genericProductId = String(body.genericProductId ?? source.product?.canonicalProduct?.genericProductId ?? "").trim();
  if (!categoryId) return NextResponse.json({ error: "Choose a category or subcategory" }, { status: 400 });
  if (!genericProductId) return NextResponse.json({ error: "Choose a generic product for trend grouping" }, { status: 400 });

  const [category, genericProduct] = await Promise.all([
    db.category.findFirst({ where: { id: categoryId, countryId: source.shop.countryId, status: "ACTIVE" }, select: { id: true, canonicalCategoryId: true } }),
    db.genericProduct.findFirst({ where: { id: genericProductId, active: true }, select: { id: true, slug: true, categoryIdentityId: true } }),
  ]);
  if (!category) return NextResponse.json({ error: "Choose an active category from this shop's country" }, { status: 409 });
  if (!genericProduct) return NextResponse.json({ error: "Choose an active generic product" }, { status: 409 });
  if (genericProduct.slug.startsWith("category-") || genericProduct.slug.startsWith("auto-")) {
    return NextResponse.json({ error: "Choose a concrete product-type generic, not a category or exact-title fallback" }, { status: 409 });
  }
  if (genericProduct.categoryIdentityId !== category.canonicalCategoryId) {
    return NextResponse.json({ error: "The generic product must belong to the selected category" }, { status: 409 });
  }

  const targetKind = SOURCE_KINDS.has(String(body.kind)) ? String(body.kind) : source.kind;
  const itemLocator = body.itemLocator == null ? source.itemLocator : String(body.itemLocator).trim().slice(0, 2_000) || null;
  if (targetKind !== "DETAIL_PAGE" && !itemLocator) return NextResponse.json({ error: "Add a stable item locator for a shared page or feed" }, { status: 400 });

  const facets = {
    brand: facetValue(body.facets, "brand", source.candidateBrand),
    variety: facetValue(body.facets, "variety", null),
    weight: facetValue(body.facets, "weight", source.candidateUnit),
  };
  const canonicalUnit = facets.weight ?? source.candidateUnit ?? "";
  const exactIdentity = deriveExactCatalogIdentity({
    name: exactName,
    unit: canonicalUnit,
    brand: facets.brand,
    candidateMeta: source.candidateMeta,
  });
  const exactMatchKey = exactCatalogMatchKey(exactIdentity, exactName);
  const exactSlug = exactCatalogSlug(source.shop.countryId, exactMatchKey, exactName);
  const now = new Date();

  const result = await db.$transaction(async (tx) => {
    const identity = await tx.productIdentity.upsert({
      where: { canonicalKey: exactIdentity.canonicalKey },
      create: {
        canonicalKey: exactIdentity.canonicalKey,
        canonicalName: exactName,
        canonicalBrand: facets.brand,
        canonicalUnit,
        countryId: null,
        genericProductId: genericProduct.id,
        mergeStatus: "CONFIRMED",
        mergeMethod: "MANUAL",
        confidence: exactIdentity.confidence / 100,
        reviewedById: admin.id,
        reviewedAt: now,
      },
      update: {
        canonicalName: exactName,
        canonicalBrand: facets.brand,
        canonicalUnit,
        countryId: null,
        genericProductId: genericProduct.id,
        mergeStatus: "CONFIRMED",
        mergeMethod: "MANUAL",
        confidence: exactIdentity.confidence / 100,
        reviewedById: admin.id,
        reviewedAt: now,
      },
    });

    let product = await tx.product.findUnique({
      where: { countryId_canonicalProductId: { countryId: source.shop.countryId, canonicalProductId: identity.id } },
    });
    if (product) {
      product = await tx.product.update({
        where: { id: product.id },
        data: {
          categoryId: category.id,
          name: exactName,
          brand: facets.brand,
          unit: canonicalUnit,
          imageUrl: source.candidateImageUrl,
          origin: "PROVIDER",
          status: "ACTIVE",
        },
      });
    } else if (source.product) {
      product = await tx.product.update({
        where: { id: source.product.id },
        data: {
          canonicalProductId: identity.id,
          categoryId: category.id,
          name: exactName,
          brand: facets.brand,
          unit: canonicalUnit,
          matchKey: exactMatchKey,
          imageUrl: source.candidateImageUrl,
          origin: "PROVIDER",
          status: "ACTIVE",
        },
      });
    } else {
      product = await tx.product.create({
        data: {
          canonicalProductId: identity.id,
          countryId: source.shop.countryId,
          categoryId: category.id,
          slug: exactSlug,
          name: exactName,
          brand: facets.brand,
          unit: canonicalUnit,
          matchKey: exactMatchKey,
          origin: "PROVIDER",
          status: "ACTIVE",
          imageUrl: source.candidateImageUrl,
          description: "Exact provider item published from its auditable raw shop record.",
        },
      });
    }

    let listing = await tx.listing.findUnique({ where: { shopId_matchKey: { shopId: source.shopId, matchKey: exactMatchKey } } });
    if (listing) {
      listing = await tx.listing.update({
        where: { id: listing.id },
        data: {
          productId: product.id,
          shopProductName: exactName,
          url: targetKind === "DETAIL_PAGE" ? source.canonicalUrl : listing.url,
          imageUrl: source.candidateImageUrl,
          inStock: source.candidateInStock ?? listing.inStock,
          status: "ACTIVE",
          lastSeenAt: source.lastSeenAt,
        },
      });
    } else if (source.listingId) {
      listing = await tx.listing.update({
        where: { id: source.listingId },
        data: {
          productId: product.id,
          matchKey: exactMatchKey,
          shopProductName: exactName,
          url: targetKind === "DETAIL_PAGE" ? source.canonicalUrl : undefined,
          imageUrl: source.candidateImageUrl,
          inStock: source.candidateInStock ?? true,
          status: "ACTIVE",
          lastSeenAt: source.lastSeenAt,
        },
      });
    } else {
      listing = await tx.listing.create({
        data: {
          shopId: source.shopId,
          productId: product.id,
          matchKey: exactMatchKey,
          shopProductName: exactName,
          url: targetKind === "DETAIL_PAGE" ? source.canonicalUrl : null,
          imageUrl: source.candidateImageUrl,
          inStock: source.candidateInStock ?? true,
          status: "ACTIVE",
          firstSeenAt: source.firstSeenAt,
          lastSeenAt: source.lastSeenAt,
        },
      });
    }

    await tx.productFeature.deleteMany({
      where: { productIdentityId: identity.id, source: "ADMIN", key: { in: [...FACET_KEYS] } },
    });
    const featureRows = FACET_KEYS.flatMap((key) => {
      const value = facets[key];
      if (!value) return [];
      const normalizedValue = normalizeFacet(value);
      return normalizedValue ? [{ productIdentityId: identity.id, key, value, normalizedValue, source: "ADMIN", confidence: 1 }] : [];
    });
    if (featureRows.length) await tx.productFeature.createMany({ data: featureRows, skipDuplicates: true });

    if (
      source.candidatePrice != null
      && source.candidateInStock !== false
      && source.harvestAttempt
      && source.harvestAttempt.shopId === source.shopId
      && ["SUCCESS", "PARTIAL"].includes(source.harvestAttempt.status)
    ) {
      const recordedAt = new Date(source.lastSeenAt);
      recordedAt.setUTCHours(0, 0, 0, 0);
      const existingPrice = await tx.priceRecord.findUnique({
        where: { listingId_recordedAt: { listingId: listing.id, recordedAt } },
      });
      // Several raw URLs can describe the same exact shop item. Preserve all
      // raw observations, while the daily listing projection keeps that day's
      // lowest verified offer and the provenance that supplied it.
      if (!existingPrice || source.candidatePrice < existingPrice.price) {
        await tx.priceRecord.upsert({
          where: { listingId_recordedAt: { listingId: listing.id, recordedAt } },
          create: {
            listingId: listing.id,
            price: source.candidatePrice,
            inStock: source.candidateInStock ?? true,
            recordedAt,
            source: "SYNC",
            syncRunId: source.harvestAttempt.syncRunId,
            harvestAttemptId: source.harvestAttempt.id,
          },
          update: {
            price: source.candidatePrice,
            inStock: source.candidateInStock ?? true,
            source: "SYNC",
            syncRunId: source.harvestAttempt.syncRunId,
            harvestAttemptId: source.harvestAttempt.id,
          },
        });
      }
    } else if (source.candidateInStock === false) {
      // Out-of-stock provider amounts are retained only in the raw source
      // observation; never publish them as a daily supplier price.
      const recordedAt = new Date(source.lastSeenAt);
      recordedAt.setUTCHours(0, 0, 0, 0);
      await tx.priceRecord.deleteMany({ where: { listingId: listing.id, recordedAt, source: "SYNC" } });
    }

    if (targetKind === "DETAIL_PAGE") {
      await tx.listingSource.updateMany({ where: { listingId: listing.id, isPrimary: true, id: { not: id } }, data: { isPrimary: false } });
    }
    const updated = await tx.listingSource.update({
      where: { id },
      data: {
        listingId: listing.id,
        productId: product.id,
        status: "ACTIVE",
        decision: "CLASSIFY_PUBLISH",
        isPrimary: targetKind === "DETAIL_PAGE",
        kind: targetKind,
        locatorType: body.locatorType == null ? source.locatorType : String(body.locatorType).slice(0, 40) || null,
        itemLocator,
        fieldMap: body.fieldMap == null ? source.fieldMap : JSON.stringify(body.fieldMap).slice(0, 10_000),
        candidateCategoryId: category.id,
        classificationScore: 100,
        classificationMethod: "ADMIN_CLASSIFICATION",
        reviewNote: String(body.reviewNote ?? (source.status === "ACTIVE" ? "Classification updated" : "Classified and published as an exact item")).slice(0, 500),
        reviewedById: admin.id,
        reviewedAt: now,
      },
    });
    return { source: updated, listing, product };
  }, { maxWait: 10_000, timeout: 20_000 });

  const queued = await enqueueImportJob({ shopId: source.shopId, trigger: "MANUAL", operation: "PRICE_REFRESH" });
  invalidateMarketCache();
  return NextResponse.json({
    ok: true,
    action: "classify",
    status: result.source.status,
    listingId: result.listing.id,
    productId: result.product.id,
    genericProductId: genericProduct.id,
    priceRefreshJobId: queued.job.id,
    deduplicated: queued.deduplicated,
  });
}
