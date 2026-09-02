import { NextRequest, NextResponse } from "next/server";
import { getCountry, getProductDetail } from "@/lib/market";
import { getSiteConfig } from "@/lib/config";
import { getCurrentUser } from "@/lib/auth";

// Quick-view payload used by the modal on product rows.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ country: string; slug: string }> }
) {
  const { country: slug, slug: productSlug } = await params;
  const country = await getCountry(slug);
  if (!country) return NextResponse.json({ error: "Country not found" }, { status: 404 });

  const [config, user] = await Promise.all([getSiteConfig(), getCurrentUser()]);
  const detail = await getProductDetail(
    country,
    productSlug,
    Number(config["community.consensusWindowDays"] ?? 30),
    user?.id
  );
  if (!detail) return NextResponse.json({ error: "Product not found" }, { status: 404 });

  return NextResponse.json({
    product: {
      product: {
        name: detail.product.name,
        brand: detail.product.brand,
        unit: detail.product.unit,
        emoji: detail.product.emoji,
        imageUrl: detail.product.imageUrl,
        unitPriceLabel: detail.product.unitPriceLabel,
        categoryName: detail.product.subName ? `${detail.product.categoryName} › ${detail.product.subName}` : detail.product.categoryName,
        note: detail.product.note,
      },
      bestPrice: detail.bestPrice,
      bestShop: detail.bestShop ? { name: detail.bestShop.name, color: detail.bestShop.color } : null,
      low30: detail.low30,
      high30: detail.high30,
      dayPct: detail.dayPct,
      weekPct: detail.weekPct,
      providerCount: detail.providerCount,
      providers: detail.providers.map((p) => ({
        shop: { name: p.shop.name, color: p.shop.color },
        price: p.price,
        inStock: p.inStock,
        day: p.day,
      })),
      consensus: detail.consensus,
      consensusWindow: detail.consensusWindow,
      reportCount: detail.reportCount,
      metrics: detail.metrics,
      watchers: detail.watchers,
      isWatched: detail.isWatched,
      slug: detail.product.slug,
      productId: detail.product.id,
    },
  });
}
