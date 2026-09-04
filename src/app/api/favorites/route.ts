import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

// GET /api/favorites — the signed-in user's watch list slugs
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ signedIn: false, slugs: [] });
  const rows = await db.favorite.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: {
      product: {
        select: {
          id: true,
          slug: true,
          name: true,
          emoji: true,
          unit: true,
          country: { select: { slug: true, currencySymbol: true } },
        },
      },
    },
  });
  return NextResponse.json({
    signedIn: true,
    slugs: rows.map((r) => r.product.slug),
    items: rows.map((r) => ({
      productId: r.product.id,
      slug: r.product.slug,
      name: r.product.name,
      emoji: r.product.emoji,
      unit: r.product.unit,
      countrySlug: r.product.country.slug,
      currencySymbol: r.product.country.currencySymbol,
      targetPrice: r.targetPrice,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}

// PATCH /api/favorites — set or clear a target-price alert for a watched product
// { productId, targetPrice: number | null }
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to set target prices", needAuth: true }, { status: 401 });
  try {
    const body = await req.json();
    const productId = String(body.productId ?? "");
    const existing = await db.favorite.findUnique({
      where: { userId_productId: { userId: user.id, productId } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Watch the product first, then set a target" }, { status: 400 });
    }
    let targetPrice: number | null = null;
    if (body.targetPrice != null && body.targetPrice !== "") {
      targetPrice = Number(body.targetPrice);
      if (!isFinite(targetPrice) || targetPrice <= 0 || targetPrice > 10_000_000) {
        return NextResponse.json({ error: "Enter a sensible target price" }, { status: 400 });
      }
    }
    await db.favorite.update({
      where: { id: existing.id },
      data: { targetPrice, lastTargetNotifiedAt: null }, // re-arm on change
    });
    return NextResponse.json({ ok: true, targetPrice });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

// POST /api/favorites — toggle watch on a product { productId, on?: bool }
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to watch prices", needAuth: true }, { status: 401 });
  try {
    const body = await req.json();
    const productId = String(body.productId ?? "");
    const product = await db.product.findUnique({ where: { id: productId }, select: { id: true, slug: true, name: true } });
    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });

    const existing = await db.favorite.findUnique({
      where: { userId_productId: { userId: user.id, productId } },
    });
    const wantOn = typeof body.on === "boolean" ? body.on : !existing;

    if (wantOn && !existing) {
      await db.favorite.create({ data: { userId: user.id, productId } });
      await db.notification.create({
        data: {
          userId: user.id,
          type: "SYSTEM",
          title: `Watching ${product.name}`,
          body: "We'll notify you when this price moves at any tracked shop.",
          link: null,
          productId,
        },
      });
      return NextResponse.json({ on: true });
    }
    if (!wantOn && existing) {
      await db.favorite.delete({ where: { id: existing.id } });
      return NextResponse.json({ on: false });
    }
    return NextResponse.json({ on: Boolean(existing) });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
