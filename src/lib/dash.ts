// Shop-owner dashboard (/me/dashboard) — competitor analysis for the user's shops.
// Answers: where am I expensive vs the market best? who beats me and by how
// much? what should I reprice today?
import { db } from "./db";
import { sendEmail } from "./email";
import { addDays, dayKey } from "./format";
import { PUBLISHED_PRICE_SOURCES } from "./price-provenance";

export type DashListing = {
  productId: string;
  productSlug: string;
  productName: string;
  emoji: string;
  unit: string;
  categoryName: string;
  myPrice: number | null;
  myInStock: boolean;
  marketBest: number | null;
  marketBestShop: string | null;
  gapPct: number | null; // my price vs market best (positive = I'm pricier)
  competitors: { shopName: string; price: number; inStock: boolean }[];
};

export type DashShop = {
  id: string;
  name: string;
  countrySlug: string;
  countryFlag: string;
  currencySymbol: string;
  listings: DashListing[];
  stats: {
    tracked: number;
    inStock: number;
    oos: number;
    cheapestOn: number;
    aboveMarket: number;
    avgGapPct: number | null;
    potentialSavings: number; // sum of (my price - market best) over listings where pricier
  };
};

export async function getOwnerDashboard(userId: string): Promise<DashShop[]> {
  const shops = await db.shop.findMany({
    where: { ownerId: userId, status: "ACTIVE" },
    include: { country: true },
    orderBy: { name: "asc" },
  });
  if (!shops.length) return [];

  const out: DashShop[] = [];
  for (const shop of shops) {
    const listings = await db.listing.findMany({
      where: { shopId: shop.id, status: "ACTIVE" },
      include: { product: { include: { category: true } } },
    });

    // latest record per listing
    const listingIds = listings.map((l) => l.id);
    const since = addDays(new Date(), -10);
    const records = listingIds.length
      ? await db.priceRecord.findMany({
          where: {
            listingId: { in: listingIds },
            recordedAt: { gte: since },
            source: { in: [...PUBLISHED_PRICE_SOURCES] },
          },
          orderBy: { recordedAt: "desc" },
        })
      : [];
    const latestByListing = new Map<string, { price: number; inStock: boolean }>();
    for (const r of records) {
      if (!latestByListing.has(r.listingId)) latestByListing.set(r.listingId, { price: r.price, inStock: r.inStock });
    }

    // competitor latest prices for the same products (any shop in the country)
    const productIds = listings.map((l) => l.productId);
    const rivals = productIds.length
      ? await db.listing.findMany({
          where: { productId: { in: productIds }, shop: { countryId: shop.countryId, status: "ACTIVE" }, shopId: { not: shop.id } },
          include: { product: true, shop: { select: { name: true } } },
        })
      : [];
    const rivalIds = rivals.map((r) => r.id);
    const rivalRecords = rivalIds.length
      ? await db.priceRecord.findMany({
          where: {
            listingId: { in: rivalIds },
            recordedAt: { gte: since },
            source: { in: [...PUBLISHED_PRICE_SOURCES] },
          },
          orderBy: { recordedAt: "desc" },
        })
      : [];
    const rivalLatest = new Map<string, { price: number; inStock: boolean; shopName: string }>();
    for (const r of rivalRecords) {
      if (!rivalLatest.has(r.listingId)) {
        const listing = rivals.find((x) => x.id === r.listingId)!;
        rivalLatest.set(r.listingId, { price: r.price, inStock: r.inStock, shopName: listing.shop.name });
      }
    }
    // group rival prices by product
    const rivalByProduct = new Map<string, { shopName: string; price: number; inStock: boolean }[]>();
    for (const [lid, v] of rivalLatest) {
      const listing = rivals.find((x) => x.id === lid)!;
      const arr = rivalByProduct.get(listing.productId) ?? [];
      arr.push({ shopName: v.shopName, price: v.price, inStock: v.inStock });
      rivalByProduct.set(listing.productId, arr);
    }

    const dashListings: DashListing[] = [];
    let cheapestOn = 0;
    let aboveMarket = 0;
    const gaps: number[] = [];
    let potentialSavings = 0;

    for (const l of listings) {
      const mine = latestByListing.get(l.id) ?? null;
      const rivalsForProduct = (rivalByProduct.get(l.productId) ?? []).sort((a, b) => a.price - b.price);
      // An unavailable offer is not a comparable market price. In particular,
      // never fall back to an out-of-stock price when every rival is sold out:
      // many retailers leave a stale/placeholder amount on unavailable items.
      const pool = rivalsForProduct.filter((r) => r.inStock);
      const marketBest = pool.length ? pool[0].price : null;
      const marketBestShop = pool.length ? pool[0].shopName : null;

      let gapPct: number | null = null;
      if (mine?.inStock && marketBest != null && marketBest > 0) {
        gapPct = +(((mine.price - marketBest) / marketBest) * 100).toFixed(1);
        if (gapPct <= 0) cheapestOn += 1;
        else {
          aboveMarket += 1;
          gaps.push(gapPct);
          potentialSavings += mine.price - marketBest;
        }
      } else if (mine?.inStock && !pool.length) {
        cheapestOn += 1; // only carrier
      }

      dashListings.push({
        productId: l.productId,
        productSlug: l.product.slug,
        productName: l.product.name,
        emoji: l.product.emoji,
        unit: l.product.unit,
        categoryName: l.product.category.name,
        myPrice: mine?.price ?? null,
        myInStock: mine?.inStock ?? false,
        marketBest,
        marketBestShop,
        gapPct,
        competitors: pool.slice(0, 5),
      });
    }

    dashListings.sort((a, b) => (b.gapPct ?? -999) - (a.gapPct ?? -999));

    out.push({
      id: shop.id,
      name: shop.name,
      countrySlug: shop.country.slug,
      countryFlag: shop.country.flag,
      currencySymbol: shop.country.currencySymbol,
      listings: dashListings,
      stats: {
        tracked: dashListings.length,
        inStock: dashListings.filter((x) => x.myInStock).length,
        oos: dashListings.filter((x) => !x.myInStock).length,
        cheapestOn,
        aboveMarket,
        avgGapPct: gaps.length ? +(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1) : null,
        potentialSavings: Math.round(potentialSavings * 100) / 100,
      },
    });
  }
  return out;
}

// claim an unowned shop (self-service link for shop owners)
export async function claimShop(userId: string, shopId: string): Promise<{ ok: true; pending: boolean } | { ok: false; error: string; status: number }> {
  const shop = await db.shop.findUnique({ where: { id: shopId } });
  if (!shop) return { ok: false, error: "Shop not found", status: 404 };
  if (shop.ownerId === userId) return { ok: false, error: "You already own this shop", status: 409 };
  if (shop.ownerId && shop.ownerId !== userId) return { ok: false, error: "This shop already has an owner", status: 409 };

  const pending = await db.shopClaim.findFirst({ where: { shopId, status: "PENDING" }, select: { userId: true } });
  if (pending) {
    return pending.userId === userId
      ? { ok: true, pending: true }
      : { ok: false, error: "Another claim is already under review", status: 409 };
  }

  try {
    await db.shopClaim.upsert({
      where: { shopId_userId: { shopId, userId } },
      create: { shopId, userId },
      update: { status: "PENDING", note: null },
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      return { ok: false, error: "Another claim is already under review", status: 409 };
    }
    throw error;
  }

  const claimant = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
  if (claimant) {
    await sendEmail({
      to: claimant.email,
      subject: `Claim received — ${shop.name}`,
      body: `Hi ${claimant.name},\n\nWe received your ownership claim for "${shop.name}". You will get another email when an administrator has reviewed it.\n\n— MyPriceLens`,
      kind: "CLAIM",
      relatedId: shop.id,
    });
  }
  return { ok: true, pending: true };
}

export async function reviewShopClaim(shopId: string, action: "approveClaim" | "rejectClaim") {
  const approved = action === "approveClaim";
  const result = await db.$transaction(async (tx) => {
    const claim = await tx.shopClaim.findFirst({
      where: { shopId, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      include: { shop: { select: { name: true } }, user: { select: { name: true, email: true, role: true, roles: true } } },
    });
    if (!claim) return { kind: "missing" as const };

    if (approved) {
      const assigned = await tx.shop.updateMany({ where: { id: shopId, ownerId: null }, data: { ownerId: claim.userId } });
      if (!assigned.count) return { kind: "owned" as const };

      let grantedRoles: string[];
      try {
        const parsed = JSON.parse(claim.user.roles ?? "[]");
        grantedRoles = Array.isArray(parsed) ? parsed.filter((role): role is string => typeof role === "string") : [];
      } catch {
        grantedRoles = [];
      }
      grantedRoles = [...new Set(["USER", ...grantedRoles, "SHOP_OWNER"])];

      await Promise.all([
        tx.shopClaim.updateMany({ where: { id: claim.id, status: "PENDING" }, data: { status: "APPROVED" } }),
        tx.shopClaim.updateMany({
          where: { shopId, status: "PENDING", id: { not: claim.id } },
          data: { status: "REJECTED", note: "Another ownership claim was approved." },
        }),
        tx.user.update({
          where: { id: claim.userId },
          data: { role: claim.user.role === "ADMIN" ? "ADMIN" : "SHOP_OWNER", roles: JSON.stringify(grantedRoles) },
        }),
        tx.notification.create({
          data: {
            userId: claim.userId,
            type: "SYSTEM",
            title: `Shop claim approved — ${claim.shop.name}`,
            body: "Your ownership claim was approved. The shop dashboard is ready in your account.",
            link: "/me/dashboard",
          },
        }),
      ]);
    } else {
      await Promise.all([
        tx.shopClaim.update({ where: { id: claim.id }, data: { status: "REJECTED" } }),
        tx.notification.create({
          data: {
            userId: claim.userId,
            type: "SYSTEM",
            title: `Shop claim not approved — ${claim.shop.name}`,
            body: "Your ownership claim was reviewed but could not be approved. Contact support if you have more verification details.",
            link: "/support",
          },
        }),
      ]);
    }

    return { kind: "reviewed" as const, claim, status: approved ? "APPROVED" as const : "REJECTED" as const };
  });

  if (result.kind === "missing") return { ok: false as const, error: "No pending claim", status: 404 };
  if (result.kind === "owned") return { ok: false as const, error: "This shop already has an owner", status: 409 };

  await sendEmail({
    to: result.claim.user.email,
    subject: `Shop claim ${approved ? "approved" : "not approved"} — ${result.claim.shop.name}`,
    body: approved
      ? `Hi ${result.claim.user.name},\n\nYour ownership claim for "${result.claim.shop.name}" is approved. Your shop dashboard is available in My account.\n\n— MyPriceLens`
      : `Hi ${result.claim.user.name},\n\nWe reviewed your ownership claim for "${result.claim.shop.name}" but could not approve it. You can contact support with more verification details.\n\n— MyPriceLens`,
    kind: "CLAIM",
    relatedId: shopId,
  });
  return { ok: true as const, status: result.status };
}

// claimable shops (no owner yet) for the dash picker
export async function getClaimableShops() {
  return db.shop.findMany({
    where: { ownerId: null, status: { in: ["ACTIVE", "PENDING"] } },
    include: { country: { select: { slug: true, flag: true, name: true } } },
    orderBy: [{ countryId: "asc" }, { name: "asc" }],
    take: 100,
  }).then((rows) =>
    rows.map((s) => ({
      id: s.id,
      name: s.name,
      countrySlug: s.country.slug,
      countryFlag: s.country.flag,
      listings: 0,
    }))
  );
}
