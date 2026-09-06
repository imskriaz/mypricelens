import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canManageCountry, requireAdmin } from "@/lib/auth";

/** Create a source link for inventory review. It remains PENDING until approved. */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const shopId = String(body.shopId ?? "").trim();
  const url = String(body.url ?? "").trim();
  if (!shopId || !url) return NextResponse.json({ error: "Shop and URL are required" }, { status: 400 });
  let parsed: URL;
  try { parsed = new URL(url); } catch { return NextResponse.json({ error: "Enter a valid source URL" }, { status: 400 }); }
  const shop = await db.shop.findUnique({ where: { id: shopId }, select: { countryId: true } });
  if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  if (!await canManageCountry(admin, shop.countryId)) return NextResponse.json({ error: "This shop is outside your country scope" }, { status: 403 });
  const kind = ["DETAIL_PAGE", "LIST_PAGE", "CATEGORY_PAGE", "API_ENDPOINT"].includes(String(body.kind)) ? String(body.kind) : "DETAIL_PAGE";
  const itemLocator = body.itemLocator ? String(body.itemLocator).slice(0, 2_000) : null;
  const locatorHash = createHash("sha256").update(`${parsed.toString()}\n${itemLocator ?? ""}`).digest("hex").slice(0, 32);
  try {
    const source = await db.listingSource.create({ data: { shopId, url: parsed.toString(), canonicalUrl: parsed.toString(), sourceKey: `admin:${shopId}:${locatorHash}`, locatorHash, kind, itemLocator, origin: "ADMIN", status: "PENDING", candidateName: body.candidateName ? String(body.candidateName).slice(0, 200) : null } });
    return NextResponse.json({ ok: true, source: { id: source.id, status: source.status } }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") return NextResponse.json({ error: "This source link already exists" }, { status: 409 });
    return NextResponse.json({ error: "Could not create source link" }, { status: 500 });
  }
}
