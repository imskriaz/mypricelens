import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canManageCountry, requireAdmin } from "@/lib/auth";
import { classifyIncoming, loadMetaMap } from "@/lib/meta-map";
import { slugify } from "@/lib/matching";
import { invalidateMarketCache } from "@/lib/market";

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
  if (body.action === "merge") {
    const productId = String(body.productId ?? "");
    product = await db.product.findFirst({ where: { id: productId, countryId: source.shop.countryId } });
    if (!product) return NextResponse.json({ error: "Choose a product from this shop's country" }, { status: 400 });
  }

  if (body.action === "createProduct") {
    const name = String(source.candidateName ?? body.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "The discovery has no product name" }, { status: 400 });
    const metaMap = await loadMetaMap(source.shop.countryId);
    const classification = classifyIncoming(name, metaMap);
    const category = classification
      ? await db.category.findFirst({ where: { id: classification.categoryId, status: "ACTIVE" } })
      : await db.category.findFirst({ where: { countryId: source.shop.countryId, status: "ACTIVE" }, orderBy: { sortOrder: "asc" } });
    if (!category) return NextResponse.json({ error: "Create an active category before approving this product" }, { status: 409 });
    const matchKey = slugify(`${name}-${source.candidateUnit ?? ""}`) || `item-${source.id.slice(-8)}`;
    const duplicate = await db.product.findUnique({ where: { countryId_matchKey: { countryId: source.shop.countryId, matchKey } } });
    if (duplicate) return NextResponse.json({ error: `A matching product already exists: ${duplicate.name}. Merge into it instead.` }, { status: 409 });
    const canonical = await db.productIdentity.create({
      data: {
        canonicalKey: `country:${source.shop.countryId}:${matchKey}`,
        canonicalName: name,
        canonicalBrand: source.candidateBrand,
        canonicalUnit: source.candidateUnit ?? "",
        countryId: source.shop.countryId,
        mergeStatus: "CONFIRMED",
        mergeMethod: "MANUAL",
        reviewedById: admin.id,
        reviewedAt: new Date(),
      },
    });
    product = await db.product.create({
      data: {
        canonicalProductId: canonical.id,
        countryId: source.shop.countryId,
        categoryId: category.id,
        slug: `${slugify(name) || "item"}-${source.id.slice(-6).toLowerCase()}`,
        name,
        brand: source.candidateBrand,
        unit: source.candidateUnit ?? "",
        matchKey,
        origin: "PROVIDER",
        status: "ACTIVE",
        imageUrl: source.candidateImageUrl,
        description: "Approved from the provider link inventory.",
      },
    });
  }

  if (!product) return NextResponse.json({ error: "Choose an existing product or create a new product" }, { status: 400 });

  const result = await db.$transaction(async (tx) => {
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
    return { source: updated, listing };
  });
  invalidateMarketCache();
  return NextResponse.json({ ok: true, status: result.source.status, listingId: result.listing.id, productId: product.id });
}
