import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canManageCountry, requireAdmin } from "@/lib/auth";
import { inventorySourceKey, canonicalizeInventoryUrl, validatePublicInventoryUrl } from "@/lib/harvest/core/inventory";

export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const shopId = req.nextUrl.searchParams.get("shopId") ?? "";
  const page = Math.max(1, Number(req.nextUrl.searchParams.get("page") ?? 1) || 1);
  const status = req.nextUrl.searchParams.get("status");
  const query = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  const shop = await db.shop.findUnique({ where: { id: shopId }, select: { countryId: true } });
  if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  if (!await canManageCountry(admin, shop.countryId)) return NextResponse.json({ error: "This shop is outside your country scope" }, { status: 403 });
  const where = {
    shopId,
    ...(status && status !== "ALL" ? { status } : {}),
    ...(query ? { OR: [{ candidateName: { contains: query, mode: "insensitive" as const } }, { canonicalUrl: { contains: query, mode: "insensitive" as const } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    db.listingSource.findMany({
      where,
      include: {
        shop: { select: { name: true, countryId: true, country: { select: { flag: true } } } },
        product: {
          select: {
            name: true,
            categoryId: true,
            canonicalProduct: {
              select: {
                genericProductId: true,
                features: { where: { source: "ADMIN" }, select: { key: true, value: true } },
              },
            },
          },
        },
      },
      orderBy: [{ status: "desc" }, { lastSeenAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * 100,
      take: 100,
    }),
    db.listingSource.count({ where }),
  ]);
  return NextResponse.json({
    page,
    total,
    hasMore: page * 100 < total,
    sources: rows.map((source) => ({ id: source.id, shopId: source.shopId, shopName: source.shop.name, shopFlag: source.shop.country.flag, countryId: source.shop.countryId, listingId: source.listingId, productId: source.productId, productName: source.product?.name ?? null, productCategoryId: source.product?.categoryId ?? null, url: source.url, kind: source.kind, itemLocator: source.itemLocator, status: source.status, origin: source.origin, decision: source.decision, candidateName: source.candidateName, candidateUnit: source.candidateUnit, candidateBrand: source.candidateBrand, candidateImageUrl: source.candidateImageUrl, candidatePrice: source.candidatePrice, candidateInStock: source.candidateInStock, candidateMeta: source.candidateMeta, candidateCategoryId: source.candidateCategoryId, classificationScore: source.classificationScore, classificationMethod: source.classificationMethod, llmSuggestion: source.llmSuggestion, genericProductId: source.product?.canonicalProduct?.genericProductId ?? null, features: Object.fromEntries(source.product?.canonicalProduct?.features.map((feature) => [feature.key, feature.value]) ?? []), isPrimary: source.isPrimary, lastSeenAt: source.lastSeenAt.toISOString() })),
  });
}

/** Create a source link for inventory review. It remains PENDING until approved. */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const shopId = String(body.shopId ?? "").trim();
  const url = String(body.url ?? "").trim();
  if (!shopId || !url) return NextResponse.json({ error: "Shop and URL are required" }, { status: 400 });
  let canonicalUrl: string;
  try { canonicalUrl = await validatePublicInventoryUrl(url); } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Enter a valid public source URL" }, { status: 400 }); }
  const shop = await db.shop.findUnique({ where: { id: shopId }, select: { countryId: true, website: true } });
  if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  if (!await canManageCountry(admin, shop.countryId)) return NextResponse.json({ error: "This shop is outside your country scope" }, { status: 403 });
  const sourceHost = new URL(canonicalUrl).hostname.replace(/^www\./, "").toLowerCase();
  const shopHost = new URL(shop.website).hostname.replace(/^www\./, "").toLowerCase();
  if (sourceHost !== shopHost && !sourceHost.endsWith(`.${shopHost}`) && !shopHost.endsWith(`.${sourceHost}`)) {
    return NextResponse.json({ error: "The source link must belong to the selected shop" }, { status: 400 });
  }
  const productId = body.productId ? String(body.productId) : null;
  if (productId) {
    const product = await db.product.findFirst({ where: { id: productId, countryId: shop.countryId }, select: { id: true } });
    if (!product) return NextResponse.json({ error: "Choose a product from this shop's country" }, { status: 400 });
  }
  const kind = ["DETAIL_PAGE", "LIST_PAGE", "CATEGORY_PAGE", "API_ENDPOINT"].includes(String(body.kind)) ? String(body.kind) : "DETAIL_PAGE";
  const itemLocator = body.itemLocator ? String(body.itemLocator).slice(0, 2_000) : null;
  if (kind !== "DETAIL_PAGE" && !itemLocator) return NextResponse.json({ error: "Add an item locator for a shared listing or feed" }, { status: 400 });
  const locatorHash = itemLocator ? createHash("sha256").update(itemLocator).digest("hex") : "";
  const sourceKey = inventorySourceKey(shopId, canonicalizeInventoryUrl(canonicalUrl), locatorHash);
  try {
    const source = await db.listingSource.create({ data: { shopId, productId, url: canonicalUrl, canonicalUrl, sourceKey, locatorHash, kind, itemLocator, origin: "ADMIN", status: "PENDING", candidateName: body.candidateName ? String(body.candidateName).slice(0, 200) : null } });
    return NextResponse.json({ ok: true, source: { id: source.id, status: source.status } }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return NextResponse.json({ error: "This source link already exists" }, { status: 409 });
    return NextResponse.json({ error: "Could not create source link" }, { status: 500 });
  }
}
