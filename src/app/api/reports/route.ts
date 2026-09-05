import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, resolveGuestUser } from "@/lib/auth";
import { getSiteConfig, isOtpDevDisplayEnabled } from "@/lib/config";
import { invalidateMarketCache } from "@/lib/market";

// POST — submit a community price report (user-submitted; stored in UserReport,
// never mixed with provider PriceRecords).
//
// Two channels share this one common handler:
//   channel "store"  → free-text storeName + location (user typed, NOT a dropdown, both optional)
//   channel "online" → optional shopId when bought at a tracked provider
// Guests may submit with name/email/phone — a NEW email creates an account and
// signs in automatically; an EXISTING email gets a one-time code challenge.
export async function POST(req: NextRequest) {
  const config = await getSiteConfig();
  if (!config["community.reportsEnabled"]) {
    return NextResponse.json({ error: "Community reports are disabled" }, { status: 403 });
  }

  let user = await getCurrentUser();
  const requireLogin = Boolean(config["community.requireLogin"]);

  try {
    const body = await req.json();
    const productId = String(body.productId ?? "");
    const price = Number(body.price);
    const channel = body.channel === "online" ? "online" : "store";
    const storeName = String(body.storeName ?? "").trim().slice(0, 80) || null;
    const location = String(body.location ?? "").trim().slice(0, 120) || null;
    const shopId = body.shopId ? String(body.shopId) : null;
    const note = body.note ? String(body.note).slice(0, 200) : null;

    if (!productId) return NextResponse.json({ error: "Missing product" }, { status: 400 });
    if (!isFinite(price) || price <= 0 || price > 10_000_000) {
      return NextResponse.json({ error: "Enter a valid price" }, { status: 400 });
    }
    // store name & location are fully optional free-text hints now

    const product = await db.product.findUnique({ where: { id: productId } });
    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
    if (shopId) {
      const shop = await db.shop.findUnique({ where: { id: shopId } });
      if (!shop || shop.countryId !== product.countryId) {
        return NextResponse.json({ error: "Invalid shop for this product" }, { status: 400 });
      }
    }

    // guest → create account & sign in (unless login is required)
    let accountCreated = false;
    if (!user) {
      if (requireLogin) {
        return NextResponse.json({ error: "Sign in to report prices" }, { status: 401 });
      }
      if (!config["intake.guestAccounts"]) {
        return NextResponse.json({ error: "Guest submissions are currently disabled" }, { status: 403 });
      }
      const guest = await resolveGuestUser(body, isOtpDevDisplayEnabled(config, process.env.NODE_ENV, body.email));
      if (!guest.ok) {
        if ("otpRequired" in guest) {
          return NextResponse.json(
            { otpRequired: true, email: guest.email, devCode: guest.devCode, error: guest.error },
            { status: 200 }
          );
        }
        return NextResponse.json({ error: guest.error }, { status: guest.status });
      }
      user = { id: guest.user.id, name: guest.user.name, email: guest.user.email, role: guest.user.role, roles: guest.user.roles ?? [guest.user.role], phone: null, handle: null, avatarEmoji: "🙂", locale: "en" };
      accountCreated = guest.created;
    }

    const report = await db.userReport.create({
      data: {
        productId,
        userId: user.id,
        shopId: channel === "online" ? shopId : null,
        price: Math.round(price * 100) / 100,
        channel,
        storeName,
        location,
        note,
      },
    });
    invalidateMarketCache();
    return NextResponse.json({ ok: true, reportId: report.id, accountCreated });
  } catch {
    return NextResponse.json({ error: "Could not submit report" }, { status: 500 });
  }
}

// GET — reports for a product (community pool only)
export async function GET(req: NextRequest) {
  const productId = req.nextUrl.searchParams.get("productId");
  if (!productId) return NextResponse.json({ items: [] });
  const reports = await db.userReport.findMany({
    where: { productId },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { user: { select: { name: true } }, shop: { select: { name: true } } },
  });
  return NextResponse.json({
    items: reports.map((r) => ({
      id: r.id,
      userName: r.user.name,
      shopName: r.shop?.name ?? null,
      channel: r.channel,
      storeName: r.storeName,
      location: r.location,
      price: r.price,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}
