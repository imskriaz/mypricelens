// Producer exchange — supply listings + bids (B2B price discovery).
// Producers list what they grow/make; shop owners and buyers bid per unit.
import { db } from "./db";
import type { CountryRow } from "./market";

export type ExchangeOffer = {
  id: string;
  title: string;
  unit: string;
  quantity: number;
  askingPrice: number;
  note: string | null;
  location: string | null;
  status: string;
  createdAt: string;
  expiresAt: string | null;
  producer: { id: string; name: string };
  product: { slug: string; name: string; emoji: string } | null;
  marketRef: { price: number; shopName: string } | null; // current retail best for context
  bids: {
    id: string;
    bidderName: string;
    price: number;
    quantity: number;
    message: string | null;
    status: string;
    createdAt: string;
    isMine: boolean;
  }[];
  bidCount: number;
  bestBid: number | null;
};

export async function getExchange(countrySlug: string, viewerId?: string): Promise<ExchangeOffer[]> {
  const country = await db.country.findFirst({ where: { slug: countrySlug, active: true } });
  if (!country) return [];

  const offers = await db.producerOffer.findMany({
    where: { countryId: country.id, status: { in: ["OPEN", "MATCHED"] } },
    orderBy: { createdAt: "desc" },
    include: {
      producer: { select: { id: true, name: true } },
      product: { select: { slug: true, name: true, emoji: true } },
      bids: { orderBy: { price: "desc" }, include: { bidder: { select: { id: true, name: true } } } },
    },
  });

  // retail reference prices (best per product) for side-by-side context
  const refCards = await buildRefMap(country, offers);
  return offers.map((o) => mapOffer(o, refCards, viewerId));
}

// Detail view for a single offer at /:country/marketplace/offers/[offerId].
export async function getOfferDetail(
  countrySlug: string,
  offerId: string,
  viewerId?: string
): Promise<ExchangeOffer | null> {
  const country = await db.country.findFirst({ where: { slug: countrySlug, active: true } });
  if (!country) return null;
  const offer = await db.producerOffer.findFirst({
    where: { id: offerId, countryId: country.id },
    include: {
      producer: { select: { id: true, name: true } },
      product: { select: { slug: true, name: true, emoji: true } },
      bids: { orderBy: { createdAt: "desc" }, include: { bidder: { select: { id: true, name: true } } } },
    },
  });
  if (!offer) return null;
  const refCards = await buildRefMap(country, [offer]);
  return mapOffer(offer, refCards, viewerId);
}

// structural type matching a producerOffer row with relations included
type OfferWithRelations = {
  id: string;
  title: string;
  unit: string;
  quantity: number;
  askingPrice: number;
  note: string | null;
  location: string | null;
  status: string;
  createdAt: Date;
  expiresAt: Date | null;
  producer: { id: string; name: string };
  product: { slug: string; name: string; emoji: string } | null;
  bids: {
    id: string;
    price: number;
    quantity: number;
    message: string | null;
    status: string;
    createdAt: Date;
    bidder: { id: string; name: string };
  }[];
};

async function buildRefMap(
  country: CountryRow,
  offers: { product: { slug: string } | null }[]
): Promise<Map<string, { price: number | null; shopName: string | null }>> {
  const { getProductCards } = await import("./market");
  const productSlugs = [...new Set(offers.map((o) => o.product?.slug).filter((s): s is string => !!s))];
  const refCards = new Map<string, { price: number | null; shopName: string | null }>();
  if (productSlugs.length) {
    const { items } = await getProductCards(country, { perPage: 300 });
    for (const slug of productSlugs) {
      const card = items.find((c) => c.slug === slug);
      if (card) refCards.set(slug, { price: card.bestPrice, shopName: card.bestShop?.name ?? null });
    }
  }
  return refCards;
}

function mapOffer(
  o: OfferWithRelations,
  refCards: Map<string, { price: number | null; shopName: string | null }>,
  viewerId?: string
): ExchangeOffer {
  return {
    id: o.id,
    title: o.title,
    unit: o.unit,
    quantity: o.quantity,
    askingPrice: o.askingPrice,
    note: o.note,
    location: o.location,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    expiresAt: o.expiresAt ? o.expiresAt.toISOString() : null,
    producer: { id: o.producer.id, name: o.producer.name },
    product: o.product ? { slug: o.product.slug, name: o.product.name, emoji: o.product.emoji } : null,
    marketRef: o.product
      ? (() => {
          const ref = refCards.get(o.product!.slug);
          return ref && ref.price != null ? { price: ref.price, shopName: ref.shopName ?? "" } : null;
        })()
      : null,
    bids: o.bids.map((b) => ({
      id: b.id,
      bidderName: b.bidder.name,
      price: b.price,
      quantity: b.quantity,
      message: b.message,
      status: b.status,
      createdAt: b.createdAt.toISOString(),
      isMine: viewerId === b.bidder.id,
    })),
    bidCount: o.bids.length,
    bestBid: o.bids.length ? Math.max(...o.bids.map((b) => b.price)) : null,
  };
}

export type ExchangeStats = { open: number; bids: number; producers: number };

export async function getExchangeStats(countrySlug: string): Promise<ExchangeStats> {
  const country = await db.country.findFirst({ where: { slug: countrySlug, active: true } });
  if (!country) return { open: 0, bids: 0, producers: 0 };
  const [open, bids, producers] = await Promise.all([
    db.producerOffer.count({ where: { countryId: country.id, status: "OPEN" } }),
    db.producerBid.count({ where: { offer: { countryId: country.id, status: "OPEN" } } }),
    db.producerOffer.findMany({
      where: { countryId: country.id, status: "OPEN" },
      select: { producerId: true },
      distinct: ["producerId"],
    }),
  ]);
  return { open, bids, producers: producers.length };
}

export async function createOffer(input: {
  userId: string;
  countrySlug: string;
  title: string;
  unit: string;
  quantity: number;
  askingPrice: number;
  note?: string;
  location?: string;
  productSlug?: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string; status: number }> {
  if (input.title.trim().length < 4) return { ok: false, error: "Give the offer a clear title", status: 400 };
  if (!input.quantity || input.quantity <= 0) return { ok: false, error: "Enter the quantity available", status: 400 };
  if (!input.askingPrice || input.askingPrice <= 0) return { ok: false, error: "Enter your asking price per unit", status: 400 };

  const country = await db.country.findFirst({ where: { slug: input.countrySlug, active: true } });
  if (!country) return { ok: false, error: "Invalid country", status: 400 };

  const product = input.productSlug
    ? await db.product.findFirst({ where: { countryId: country.id, slug: input.productSlug } })
    : null;

  const user = await db.user.findUnique({ where: { id: input.userId }, select: { role: true, roles: true } });
  if (!user) return { ok: false, error: "User not found", status: 404 };
  let grantedRoles: string[];
  try {
    const parsed = JSON.parse(user.roles ?? "[]");
    grantedRoles = Array.isArray(parsed) ? parsed.filter((role): role is string => typeof role === "string") : [];
  } catch {
    grantedRoles = [];
  }
  grantedRoles = [...new Set(["USER", ...grantedRoles, "PRODUCER"])];

  const offer = await db.$transaction(async (tx) => {
    const created = await tx.producerOffer.create({ data: {
      countryId: country.id,
      producerId: input.userId,
      productId: product?.id ?? null,
      title: input.title.trim().slice(0, 120),
      unit: input.unit.trim().slice(0, 16) || "kg",
      quantity: input.quantity,
      askingPrice: input.askingPrice,
      note: input.note?.trim().slice(0, 400) || null,
      location: input.location?.trim().slice(0, 120) || null,
      status: "OPEN",
      expiresAt: new Date(Date.now() + 14 * 24 * 3600 * 1000),
    } });
    await tx.user.update({
      where: { id: input.userId },
      data: {
        role: user.role === "USER" ? "PRODUCER" : user.role,
        roles: JSON.stringify(grantedRoles),
      },
    });
    return created;
  });
  return { ok: true, id: offer.id };
}

export async function placeBid(input: {
  userId: string;
  offerId: string;
  price: number;
  quantity: number;
  message?: string;
}): Promise<{ ok: true; bidId: string } | { ok: false; error: string; status: number }> {
  const offer = await db.producerOffer.findUnique({ where: { id: input.offerId } });
  if (!offer) return { ok: false, error: "Offer not found", status: 404 };
  if (offer.status !== "OPEN") return { ok: false, error: "This offer is closed", status: 400 };
  if (offer.producerId === input.userId) return { ok: false, error: "You can't bid on your own offer", status: 400 };
  if (!input.price || input.price <= 0) return { ok: false, error: "Enter a bid price per unit", status: 400 };
  if (!input.quantity || input.quantity <= 0 || input.quantity > offer.quantity) {
    return { ok: false, error: `Quantity must be between 1 and ${offer.quantity} ${offer.unit}`, status: 400 };
  }

  const bid = await db.producerBid.create({
    data: {
      offerId: offer.id,
      bidderId: input.userId,
      price: input.price,
      quantity: input.quantity,
      message: input.message?.trim().slice(0, 300) || null,
    },
  });

  // notify the producer
  await db.notification.create({
    data: {
      userId: offer.producerId,
      type: "SYSTEM",
      title: `New bid on "${offer.title}"`,
      body: `Someone bid ${input.price} / ${offer.unit} for ${input.quantity} ${offer.unit}. Your asking price is ${offer.askingPrice}.`,
      link: `/${(await db.country.findUnique({ where: { id: offer.countryId } }))?.slug ?? ""}/marketplace/offers`,
    },
  });
  return { ok: true, bidId: bid.id };
}

export async function acceptBid(input: {
  userId: string;
  bidId: string;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const accepted = await db.$transaction(async (tx) => {
    const bid = await tx.producerBid.findUnique({ where: { id: input.bidId }, include: { offer: true } });
    if (!bid) return { ok: false as const, error: "Bid not found", status: 404 };
    if (bid.offer.producerId !== input.userId) return { ok: false as const, error: "Only the producer can accept bids", status: 403 };
    const claimed = await tx.producerOffer.updateMany({ where: { id: bid.offerId, status: "OPEN" }, data: { status: "MATCHED" } });
    if (!claimed.count) return { ok: false as const, error: "Offer already closed", status: 409 };
    await tx.producerBid.update({ where: { id: bid.id }, data: { status: "WON" } });
    await tx.producerBid.updateMany({ where: { offerId: bid.offerId, id: { not: bid.id } }, data: { status: "LOST" } });
    await tx.exchangeOrder.create({ data: { offerId: bid.offerId, bidId: bid.id, producerId: bid.offer.producerId, buyerId: bid.bidderId, status: "MATCHED" } });
    return { ok: true as const, bid };
  });
  if (!accepted.ok) return accepted;
  const { bid } = accepted;

  const country = await db.country.findUnique({ where: { id: bid.offer.countryId } });
  await db.notification.create({
    data: {
      userId: bid.bidderId,
      type: "SYSTEM",
      title: `Your bid won — "${bid.offer.title}"`,
      body: `Your matched order is ready to coordinate: ${bid.price} / ${bid.offer.unit} for ${bid.quantity} ${bid.offer.unit}. Open the offer to track fulfillment.`,
      link: `/${country?.slug ?? ""}/marketplace/offers/${bid.offerId}`,
    },
  });
  return { ok: true };
}

export async function updateExchangeOrder(userId: string, orderId: string, status: string, note?: string) {
  const row = await db.exchangeOrder.findUnique({ where: { id: orderId } });
  if (!row) return { ok: false as const, error: "Order not found", status: 404 };
  if (row.producerId !== userId && row.buyerId !== userId) return { ok: false as const, error: "Not your order", status: 403 };
  const transitions: Record<string, string[]> = {
    MATCHED: ["IN_PROGRESS", "CANCELLED"],
    IN_PROGRESS: ["READY", "CANCELLED"],
    READY: ["COMPLETED", "CANCELLED"],
  };
  if (!transitions[row.status]?.includes(status)) {
    return { ok: false as const, error: `Cannot change order from ${row.status} to ${status}`, status: 409 };
  }
  if (row.status === "COMPLETED" || row.status === "CANCELLED") return { ok: false as const, error: "Order is already closed", status: 409 };
  const updated = await db.exchangeOrder.updateMany({ where: { id: orderId, status: row.status }, data: { status, note: note?.trim().slice(0, 500) || undefined } });
  if (!updated.count) return { ok: false as const, error: "Order changed; refresh and try again", status: 409 };
  const order = await db.exchangeOrder.findUniqueOrThrow({ where: { id: orderId } });
  const recipient = row.producerId === userId ? row.buyerId : row.producerId;
  await db.notification.create({ data: { userId: recipient, type: "SYSTEM", title: `Exchange order ${status.toLowerCase()}`, body: `The matched order status changed to ${status.toLowerCase()}.`, link: "/me/activity" } }).catch(() => {});
  return { ok: true as const, order: { id: order.id, status: order.status, note: order.note } };
}

export async function closeOffer(input: {
  userId: string;
  offerId: string;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const offer = await db.producerOffer.findUnique({ where: { id: input.offerId } });
  if (!offer) return { ok: false, error: "Offer not found", status: 404 };
  if (offer.producerId !== input.userId) return { ok: false, error: "Only the producer can close this", status: 403 };
  await db.producerOffer.update({ where: { id: offer.id }, data: { status: "CLOSED" } });
  return { ok: true };
}
