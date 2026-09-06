import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, resolveGuestUser } from "@/lib/auth";
import { getSiteConfig, isOtpDevDisplayEnabled } from "@/lib/config";
import { makeMatchKey, slugify } from "@/lib/matching";
import { invalidateMarketCache } from "@/lib/market";
import { findOrCreateCategory } from "@/lib/community";

// POST — a user lists their own product (origin COMMUNITY).
// It gets a deterministic matchKey so a later provider sync of the same item
// matches it instead of creating a duplicate.
//
// Guests can submit too: name/email/phone/password → account auto-created &
// signed in. Categories are expandable — a "newCategory" {name, emoji} object
// creates a COMMUNITY category on the fly. An optional first price
// (price/storeName/location) files the first community price report.
export async function POST(req: NextRequest) {
  const config = await getSiteConfig();
  if (!config["community.userProductsEnabled"]) {
    return NextResponse.json({ error: "User product listings are disabled" }, { status: 403 });
  }

  let user = await getCurrentUser();

  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const brand = String(body.brand ?? "").trim() || null;
    const unit = String(body.unit ?? "").trim();
    const description = String(body.description ?? "").trim() || null;
    const emoji = String(body.emoji ?? "📦").slice(0, 4) || "📦";
    const countrySlug = String(body.countrySlug ?? "");

    if (name.length < 2) return NextResponse.json({ error: "Product name is too short" }, { status: 400 });

    const country = await db.country.findFirst({ where: { slug: countrySlug, active: true } });
    if (!country) return NextResponse.json({ error: "Invalid country" }, { status: 400 });

    // category: existing slug, subcategory slug, or a brand-new community
    // category/subcategory (newSubCategory nests under the picked parent)
    let categoryId: string;
    let categoryStatus = "ACTIVE";
    if (body.newCategory && typeof body.newCategory === "object") {
      const res = await findOrCreateCategory(country.id, body.newCategory as { name?: unknown; emoji?: unknown });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
      categoryId = res.category.id;
      categoryStatus = res.category.status;
    } else if (body.newSubCategory && typeof body.newSubCategory === "object") {
      const res = await findOrCreateCategory(country.id, body.newSubCategory as { name?: unknown; emoji?: unknown; parent?: unknown });
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
      categoryId = res.category.id;
      categoryStatus = res.category.status;
    } else if (body.sub) {
      // a subcategory slug was picked directly — must live under the picked
      // parent category (or anywhere in the country, defensively)
      const subSlug = String(body.sub);
      const cat = await db.category.findFirst({
        where: { countryId: country.id, slug: subSlug, status: { in: ["ACTIVE", "PENDING"] } },
      });
      if (cat && cat.parentId) {
        categoryId = cat.id;
        categoryStatus = cat.status;
      } else {
        const res = await findOrCreateCategory(country.id, String(body.category ?? ""));
        if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
        categoryId = res.category.id;
        categoryStatus = res.category.status;
      }
    } else {
      const res = await findOrCreateCategory(country.id, String(body.category ?? ""));
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
      categoryId = res.category.id;
      categoryStatus = res.category.status;
    }

    // guest → create account & sign in
    let accountCreated = false;
    if (!user) {
      if (!config["intake.guestAccounts"]) {
        return NextResponse.json({ error: "Sign in to list products" }, { status: 401 });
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

    const matchKey = makeMatchKey({ brand, name, unit });
    const existing = await db.product.findFirst({ where: { countryId: country.id, matchKey } });
    if (existing) {
      return NextResponse.json(
        { error: `A product matching "${name}" already exists — deterministic matchKey "${matchKey}" collides. Try adding the size/brand to differentiate.` },
        { status: 409 }
      );
    }

    // unique slug
    let slug = slugify(name) || `product-${Date.now()}`;
    if (unit) slug = `${slug}-${slugify(unit)}`;
    const slugTaken = await db.product.findFirst({ where: { countryId: country.id, slug } });
    if (slugTaken) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

    // category pending → product also starts PENDING so it stays private until approved
    const status = categoryStatus === "PENDING" ? "PENDING" : "ACTIVE";

    const canonicalProduct = await db.productIdentity.create({ data: { canonicalKey: `country:${country.id}:${matchKey}`, canonicalName: name, canonicalBrand: brand, canonicalUnit: unit, countryId: country.id } });
    const product = await db.product.create({
      data: {
        canonicalProductId: canonicalProduct.id,
        countryId: country.id,
        categoryId,
        slug,
        name,
        brand,
        unit,
        description: description ?? `${name} — listed by a community member. Provider shops don't sync this item yet; community-reported prices are the current signal.`,
        emoji,
        matchKey,
        origin: "COMMUNITY",
        status,
        submittedById: user.id,
      },
    });

    // optional first community price report
    let reportId: string | null = null;
    const firstPrice = Number(body.firstPrice);
    if (isFinite(firstPrice) && firstPrice > 0 && firstPrice <= 10_000_000) {
      if (!config["community.reportsEnabled"]) {
        // skip silently — the listing itself is the main action
      } else {
        const storeName = String(body.storeName ?? "").trim().slice(0, 80) || null;
        const location = String(body.location ?? "").trim().slice(0, 120) || null;
        if (storeName || body.shopId) {
          const shopId = body.shopId ? String(body.shopId) : null;
          const report = await db.userReport.create({
            data: {
              productId: product.id,
              userId: user.id,
              shopId: shopId && shopId !== "none" ? shopId : null,
              price: Math.round(firstPrice * 100) / 100,
              channel: storeName ? "store" : "online",
              storeName,
              location,
            },
          });
          reportId = report.id;
        }
      }
    }

    invalidateMarketCache();
    return NextResponse.json({
      ok: true,
      productId: product.id,
      slug: product.slug,
      status: product.status,
      accountCreated,
      reportId,
    });
  } catch {
    return NextResponse.json({ error: "Could not list product" }, { status: 500 });
  }
}
