import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

// POST /api/track — impression matrix events.
// Body: { type: "view" | "link_open", productId, shopId? }
// Aggregated into ProductMetric (views / linkOpens) — popularity signals.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const type = body.type === "link_open" ? "link_open" : "view";
    const productId = String(body.productId ?? "");
    if (!productId) return NextResponse.json({ error: "Missing product" }, { status: 400 });

    const exists = await db.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (!exists) return NextResponse.json({ error: "Unknown product" }, { status: 404 });

    if (type === "view") {
      await db.productMetric.upsert({
        where: { productId },
        update: { views: { increment: 1 } },
        create: { productId, views: 1, linkOpens: 0 },
      });
    } else {
      await db.productMetric.upsert({
        where: { productId },
        update: { linkOpens: { increment: 1 } },
        create: { productId, views: 0, linkOpens: 1 },
      });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
