import { NextRequest, NextResponse } from "next/server";
import { verifyApiKey, pushShopPrices, type PricePushItem } from "@/lib/partner";

// POST /api/partner/prices — machine endpoint. Shop owners (and admins) push
// fresh prices for their own shop with an API key:
//   headers: { "x-api-key": "pl_…" }
//   body: { shop: "bd-chaldal", items: [{ slug: "onion", price: 118, inStock: true, imageUrl: "https://…" }] }
export async function POST(req: NextRequest) {
  const key = req.headers.get("x-api-key") ?? "";
  const auth = await verifyApiKey(key, "prices.push");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await req.json().catch(() => ({}));
  const shopKey = String(body.shop ?? "");
  if (!shopKey) return NextResponse.json({ error: "Missing shop (shop key, e.g. bd-chaldal)" }, { status: 400 });
  const items = Array.isArray(body.items) ? (body.items as PricePushItem[]) : [];
  const result = await pushShopPrices(auth.userId, shopKey, items);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
