import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canManageCountry, requireAdmin } from "@/lib/auth";
import { slugify } from "@/lib/matching";
import { invalidateMarketCache } from "@/lib/market";
import { enqueueImportJob } from "@/lib/import-queue";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const source = await db.listingSource.findUnique({
    where: { id },
    include: { shop: { select: { id: true, countryId: true } }, product: true },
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
  if (source.status !== "PENDING") return NextResponse.json({ error: "Only pending inventory links can be reviewed" }, { status: 409 });

  if (body.action === "reject") {
    await db.listingSource.update({
      where: { id },
      data: {
        status: "REJECTED",
        decision: "REJECT",
        reviewNote: String(body.reviewNote ?? "Rejected during inventory review").slice(0, 500),
        reviewedById: admin.id,
        reviewedAt: new Date(),
      },
    });
    return NextResponse.json({ ok: true, status: "REJECTED" });
  }

  if (!['approve', 'merge', 'createProduct'].includes(String(body.action))) {
    return NextResponse.json({ error: "Choose approve, merge, createProduct, or reject" }, { status: 400 });
  }

  let product = source.product;
  let createProduct: { name: string; categoryId: string; matchKey: string } | null = null;
  if (body.action === "merge") {
    const productId = String(body.productId ?? "");
    product = await db.product.findFirst({ where: { id: productId, countryId: source.shop.countryId } });
    if (!product) return NextResponse.json({ error: "Choose a product from this shop's country" }, { status: 400 });
  }

  if (body.action === "createProduct") {
    const name = String(source.candidateName ?? body.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "The discovery has no product name" }, { status: 400 });
    const manualCategoryId = typeof body.categoryId === "string" ? body.categoryId : null;
    if (!manualCategoryId) return NextResponse.json({ error: "Choose a category before creating a new product" }, { status: 400 });
    const category = await db.category.findFirst({ where: { id: manualCategoryId, countryId: source.shop.countryId, status: "ACTIVE" } });
    if (!category) return NextResponse.json({ error: "Choose an active category from this product's country" }, { status: 409 });
    const matchKey = slugify(`${name}-${source.candidateUnit ?? ""}`) || `item-${source.id.slice(-8)}`;
    const duplicate = await db.product.findUnique({ where: { countryId_matchKey: { countryId: source.shop.countryId, matchKey } } });
    if (duplicate) return NextResponse.json({ error: `A matching product already exists: ${duplicate.name}. Merge into it instead.` }, { status: 409 });
    createProduct = { name, categoryId: category.id, matchKey };
  }

  if (!product && !createProduct) return NextResponse.json({ error: "Choose an existing product or create a new product" }, { status: 400 });

  const result = await db.$transaction(async (tx) => {
    if (createProduct) {
      const canonical = await tx.productIdentity.upsert({
        where: { canonicalKey: `product:${createProduct.matchKey}` },
        create: {
          canonicalKey: `product:${createProduct.matchKey}`,
          canonicalName: createProduct.name,
          canonicalBrand: source.candidateBrand,
          canonicalUnit: source.candidateUnit ?? "",
          mergeStatus: "CONFIRMED",
          mergeMethod: "MANUAL",
          reviewedById: admin.id,
          reviewedAt: new Date(),
        },
        // Canonical identities are deliberately country-neutral. Country
        // ownership lives on Product so an exact item can compare across
        // countries without altering any native price or category.
        update: { countryId: null },
      });
      product = await tx.product.create({
        data: {
          canonicalProductId: canonical.id,
          countryId: source.shop.countryId,
          categoryId: createProduct.categoryId,
          slug: `${slugify(createProduct.name) || "item"}-${source.id.slice(-6).toLowerCase()}`,
          name: createProduct.name,
          brand: source.candidateBrand,
          unit: source.candidateUnit ?? "",
          matchKey: createProduct.matchKey,
          origin: "PROVIDER",
          status: "ACTIVE",
          imageUrl: source.candidateImageUrl,
          description: "Approved from the provider link inventory.",
        },
      });
    }
    if (!product) throw new Error("Product resolution failed");
    let listing = await tx.listing.findFirst({ where: { shopId: source.shopId, productId: product.id } });
    if (!listing) {
      listing = await tx.listing.create({
        data: {
          shopId: source.shopId,
          productId: product.id,
          matchKey: product.matchKey,
          shopProductName: source.candidateName ?? product.name,
          url: source.kind === "DETAIL_PAGE" ? source.canonicalUrl : null,
          imageUrl: source.candidateImageUrl,
          inStock: source.candidateInStock ?? true,
          status: "ACTIVE",
        },
      });
    }
    const shouldBePrimary = source.kind === "DETAIL_PAGE" && (Boolean(body.isPrimary) || !listing.url);
    if (shouldBePrimary) {
      await tx.listingSource.updateMany({ where: { listingId: listing.id, isPrimary: true }, data: { isPrimary: false } });
      await tx.listing.update({
        where: { id: listing.id },
        data: { url: source.canonicalUrl, shopProductName: source.candidateName ?? undefined },
      });
    }
    const updated = await tx.listingSource.update({
      where: { id },
      data: {
        listingId: listing.id,
        productId: product.id,
        status: "ACTIVE",
        decision: body.action === "createProduct" ? "CREATE_PRODUCT" : body.action === "merge" ? "MERGE_LISTING" : "CREATE_LISTING",
        isPrimary: shouldBePrimary,
        kind: ["DETAIL_PAGE", "LIST_PAGE", "CATEGORY_PAGE", "API_ENDPOINT"].includes(String(body.kind)) ? String(body.kind) : source.kind,
        locatorType: body.locatorType == null ? source.locatorType : String(body.locatorType).slice(0, 40) || null,
        itemLocator: body.itemLocator == null ? source.itemLocator : String(body.itemLocator).slice(0, 2_000) || null,
        fieldMap: body.fieldMap == null ? source.fieldMap : JSON.stringify(body.fieldMap).slice(0, 10_000),
        reviewNote: String(body.reviewNote ?? "Approved for harvesting").slice(0, 500),
        reviewedById: admin.id,
        reviewedAt: new Date(),
      },
    });
    return { source: updated, listing, productId: product.id };
  });
  const queued = await enqueueImportJob({ shopId: source.shopId, trigger: "MANUAL", operation: "PRICE_REFRESH" });
  invalidateMarketCache();
  return NextResponse.json({ ok: true, status: result.source.status, listingId: result.listing.id, productId: result.productId, priceRefreshJobId: queued.job.id, deduplicated: queued.deduplicated });
}
