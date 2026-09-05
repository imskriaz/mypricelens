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

    // Upsert is atomic and enforces the Product FK on create. Avoid the
    // previous existence read so every impression uses one database round trip.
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
  } catch (error: unknown) {
    // A missing product now surfaces as a FK violation from the single upsert.
    // Keep the public contract of returning 404 for that case.
    if (error && typeof error === "object" && "code" in error && (error as { code?: string }).code === "P2003") {
      return NextResponse.json({ error: "Unknown product" }, { status: 404 });
    }
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
