import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, resolveGuestUser } from "@/lib/auth";
import { getSiteConfig, isOtpDevDisplayEnabled } from "@/lib/config";
import { invalidateMarketCache } from "@/lib/market";
import { inventorySourceKey, validatePublicInventoryUrl } from "@/lib/harvest/core/inventory";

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
    const submittedSourceUrl = channel === "online" ? String(body.sourceUrl ?? "").trim() : "";

    if (!productId) return NextResponse.json({ error: "Missing product" }, { status: 400 });
    if (!isFinite(price) || price <= 0 || price > 10_000_000) {
      return NextResponse.json({ error: "Enter a valid price" }, { status: 400 });
    }
    if (channel === "online" && (!shopId || !submittedSourceUrl)) {
      return NextResponse.json({ error: "Choose a shop and add the public product link for an online price" }, { status: 400 });
    }
    // store name & location are fully optional free-text hints now

    const product = await db.product.findUnique({ where: { id: productId } });
    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });
    let selectedShop: { id: string; website: string } | null = null;
    if (shopId) {
      const shop = await db.shop.findUnique({ where: { id: shopId }, select: { id: true, countryId: true, website: true, status: true } });
      if (!shop || shop.countryId !== product.countryId || shop.status !== "ACTIVE") {
        return NextResponse.json({ error: "Invalid shop for this product" }, { status: 400 });
      }
      selectedShop = shop;
    }
    if (submittedSourceUrl && !selectedShop) {
      return NextResponse.json({ error: "Choose the tracked shop for this product link" }, { status: 400 });
    }
    let canonicalSourceUrl: string | null = null;
    if (submittedSourceUrl && selectedShop) {
      try {
        canonicalSourceUrl = await validatePublicInventoryUrl(submittedSourceUrl);
      } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : "Enter a valid public product link" }, { status: 400 });
      }
      const sourceHost = new URL(canonicalSourceUrl).hostname.replace(/^www\./, "").toLowerCase();
      const shopHost = new URL(selectedShop.website).hostname.replace(/^www\./, "").toLowerCase();
      if (sourceHost !== shopHost && !sourceHost.endsWith(`.${shopHost}`) && !shopHost.endsWith(`.${sourceHost}`)) {
        return NextResponse.json({ error: "The product link must belong to the selected shop" }, { status: 400 });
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
      user = { id: guest.user.id, name: guest.user.name, email: guest.user.email, role: guest.user.role, roles: guest.user.roles ?? [guest.user.role], capabilities: { shopOwner: false, claimedProvider: false, producer: false }, phone: null, handle: null, avatarEmoji: "🙂", locale: "en" };
      accountCreated = guest.created;
    }
    if (!user) return NextResponse.json({ error: "Sign in to submit this report" }, { status: 401 });
    const authenticatedUser = user;

    const roundedPrice = Math.round(price * 100) / 100;
    const report = await db.$transaction(async (tx) => {
      const created = await tx.userReport.create({
        data: {
          productId,
          userId: authenticatedUser.id,
          shopId: channel === "online" ? shopId : null,
          price: roundedPrice,
          channel,
          storeName,
          location,
          note,
          sourceUrl: canonicalSourceUrl,
        },
      });
      if (canonicalSourceUrl && selectedShop) {
        const listing = await tx.listing.findFirst({ where: { shopId: selectedShop.id, productId }, select: { id: true } });
        const sourceKey = inventorySourceKey(selectedShop.id, canonicalSourceUrl);
        await tx.listingSource.upsert({
          where: { sourceKey },
          create: {
            shopId: selectedShop.id,
            listingId: listing?.id,
            productId,
            url: canonicalSourceUrl,
            canonicalUrl: canonicalSourceUrl,
            sourceKey,
            status: "PENDING",
            origin: "USER",
            candidateName: product.name,
            candidateUnit: product.unit,
            candidateBrand: product.brand,
            candidatePrice: roundedPrice,
            candidateInStock: true,
            submittedById: authenticatedUser.id,
          },
          update: {
            listingId: listing?.id ?? undefined,
            productId,
            candidatePrice: roundedPrice,
            candidateInStock: true,
            submittedById: authenticatedUser.id,
            lastSeenAt: new Date(),
          },
        });
      }
      return created;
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
