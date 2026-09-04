// Provider services — every provider (shops AND directory providers) lists
// what they offer under "services". Services appear on the provider's public
// page and in the Market (services tab). Buyers send service requests ("get
// an offer" from the provider), which notify the owner.
import { db } from "./db";

export type ServiceRow = {
  id: string;
  title: string;
  description: string | null;
  emoji: string;
  unit: string;
  rate: number | null;
  rateNote: string | null;
  area: string | null;
  minOrder: string | null;
  status: string;
  provider: {
    kind: "SHOP" | "PROVIDER";
    id: string;
    slug: string;
    name: string;
    color?: string;
    emoji?: string;
    type?: string;
    website?: string;
    verified?: boolean;
  } | null;
  requests: number;
  createdAt: string;
};

type ProviderRef = {
  id: string;
  slug: string;
  name: string;
  emoji: string;
  type: string;
  website: string;
  verifiedAt: Date | null;
};

type ShopRef = {
  id: string;
  slug: string;
  name: string;
  color: string;
  website: string;
};

type ServiceInput = {
  id: string;
  title: string;
  description: string | null;
  emoji: string;
  unit: string;
  rate: number | null;
  rateNote: string | null;
  area: string | null;
  minOrder: string | null;
  status: string;
  createdAt: Date;
  provider?: ProviderRef | null;
  shop?: ShopRef | null;
  _count?: { requests: number };
};

function mapService(row: ServiceInput): ServiceRow {
  const p = row.provider ?? row.shop;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    emoji: row.emoji,
    unit: row.unit,
    rate: row.rate,
    rateNote: row.rateNote,
    area: row.area,
    minOrder: row.minOrder,
    status: row.status,
    provider: p
      ? {
          kind: row.provider ? "PROVIDER" : "SHOP",
          id: p.id,
          slug: p.slug,
          name: p.name,
          ...(row.shop ? { color: row.shop.color } : { emoji: row.provider!.emoji, type: row.provider!.type, verified: row.provider!.verifiedAt != null }),
          website: p.website,
        }
      : null,
    requests: row._count?.requests ?? 0,
    createdAt: row.createdAt.toISOString(),
  };
}

const include = {
  provider: { select: { id: true, slug: true, name: true, emoji: true, type: true, website: true, verifiedAt: true } },
  shop: { select: { id: true, slug: true, name: true, color: true, website: true } },
  _count: { select: { requests: true } },
} satisfies Record<string, unknown>;

// all active services (Market services tab) — optional provider-type filter
export async function listServices(filter: { providerType?: string; countryId?: string; limit?: number } = {}): Promise<ServiceRow[]> {
  const where: Record<string, unknown> = { status: "ACTIVE" };
  if (filter.providerType) where.provider = { type: filter.providerType };
  if (filter.countryId) {
    where.OR = [
      { shop: { countryId: filter.countryId } },
      { provider: { countryId: filter.countryId } },
    ];
  }
  const rows = await db.providerService.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
    include,
    take: filter.limit ?? 80,
  });
  return rows.map((r) => mapService(r));
}

// services for one provider page (shop OR provider)
export async function listServicesFor(entity: { kind: "SHOP" | "PROVIDER"; id: string }): Promise<ServiceRow[]> {
  const where = entity.kind === "SHOP" ? { shopId: entity.id, status: "ACTIVE" } : { providerId: entity.id, status: "ACTIVE" };
  const rows = await db.providerService.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include,
  });
  return rows.map((r) => mapService(r));
}

export async function createService(input: {
  ownerKind: "SHOP" | "PROVIDER";
  ownerId: string;
  ownerIdUser: string;
  title: string;
  description?: string;
  emoji?: string;
  unit?: string;
  rate?: number;
  rateNote?: string;
  area?: string;
  minOrder?: string;
  status?: string; // claimed owners list directly; public suggestions are PENDING
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!input.title || input.title.length < 3) return { ok: false, error: "Service title is too short" };
  // verify the caller owns the entity (or is admin — checked at route level)
  if (input.ownerKind === "SHOP") {
    const shop = await db.shop.findUnique({ where: { id: input.ownerId } });
    if (!shop) return { ok: false, error: "Shop not found" };
    if (shop.ownerId !== input.ownerIdUser) return { ok: false, error: "You do not own this shop" };
  } else {
    const provider = await db.provider.findUnique({ where: { id: input.ownerId } });
    if (!provider) return { ok: false, error: "Provider not found" };
    if (provider.claimedById !== input.ownerIdUser) return { ok: false, error: "You have not claimed this provider" };
  }
  const row = await db.providerService.create({
    data: {
      ownerId: input.ownerIdUser,
      shopId: input.ownerKind === "SHOP" ? input.ownerId : null,
      providerId: input.ownerKind === "PROVIDER" ? input.ownerId : null,
      title: input.title.slice(0, 120),
      description: input.description?.slice(0, 600) ?? null,
      emoji: input.emoji?.slice(0, 8) || "🔧",
      unit: input.unit?.slice(0, 60) || "per unit",
      rate: input.rate != null && input.rate > 0 ? input.rate : null,
      rateNote: input.rateNote?.slice(0, 120) ?? null,
      area: input.area?.slice(0, 120) ?? null,
      minOrder: input.minOrder?.slice(0, 60) ?? null,
      status: input.status === "PENDING" ? "PENDING" : "ACTIVE",
    },
  });
  return { ok: true, id: row.id };
}

export async function removeService(userId: string, serviceId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await db.providerService.findUnique({ where: { id: serviceId }, include: { provider: true, shop: true } });
  if (!row) return { ok: false, error: "Service not found" };
  const owns =
    row.ownerId === userId ||
    row.shop?.ownerId === userId ||
    row.provider?.claimedById === userId;
  if (!owns) return { ok: false, error: "Not your service" };
  await db.providerService.delete({ where: { id: serviceId } });
  return { ok: true };
}

// buyer → provider request ("they can get offers also")
export async function requestService(input: {
  serviceId: string;
  userId: string | null;
  name: string;
  email: string;
  message: string;
  quantity?: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!/^\S+@\S+\.\S+$/.test(input.email)) return { ok: false, error: "Enter a valid email" };
  if (!input.message || input.message.length < 10) return { ok: false, error: "Tell them a bit about what you need (10+ characters)" };
  const service = await db.providerService.findUnique({ where: { id: input.serviceId }, include: { provider: true, shop: true } });
  if (!service || service.status !== "ACTIVE") return { ok: false, error: "Service not found" };
  const row = await db.serviceRequest.create({
    data: {
      serviceId: input.serviceId,
      userId: input.userId,
      name: input.name.slice(0, 80),
      email: input.email,
      message: input.message.slice(0, 1200),
      quantity: input.quantity?.slice(0, 80) ?? null,
      status: "NEW",
    },
  });
  // notify the owner (bell + email receipt to the requester's perspective)
  const owner =
    service.provider?.claimedById ?? service.shop?.ownerId ?? service.ownerId;
  if (owner) {
    await db.notification.create({
      data: {
        userId: owner,
        type: "SYSTEM",
        title: `New service request — ${service.title}`,
        body: `${input.name} asked about ${input.quantity ?? "your service"}. Check your shop dashboard to reply.`,
        link: "/me/dashboard",
      },
    }).catch(() => {});
  }
  return { ok: true, id: row.id };
}

export async function listServiceRequestsForOwner(userId: string) {
  const rows = await db.serviceRequest.findMany({
    where: {
      service: {
        OR: [{ ownerId: userId }, { shop: { ownerId: userId } }, { provider: { claimedById: userId } }],
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      service: {
        select: { id: true, title: true, emoji: true, unit: true, rate: true },
      },
      messages: { orderBy: { createdAt: "asc" }, select: { id: true, authorId: true, body: true, createdAt: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    name: r.name,
    email: r.email,
    message: r.message,
    quantity: r.quantity,
    createdAt: r.createdAt.toISOString(),
    service: r.service,
    messages: r.messages.map((m) => ({ id: m.id, authorId: m.authorId, body: m.body, createdAt: m.createdAt.toISOString() })),
  }));
}

export async function listServiceRequestsForRequester(userId: string) {
  const rows = await db.serviceRequest.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      service: {
        select: {
          id: true, title: true, emoji: true, unit: true, rate: true,
          shop: { select: { name: true } }, provider: { select: { name: true } },
        },
      },
      messages: { orderBy: { createdAt: "asc" }, select: { id: true, authorId: true, body: true, createdAt: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id, status: r.status, message: r.message, quantity: r.quantity,
    createdAt: r.createdAt.toISOString(),
    service: {
      id: r.service.id, title: r.service.title, emoji: r.service.emoji,
      unit: r.service.unit, rate: r.service.rate,
      providerName: r.service.provider?.name ?? r.service.shop?.name ?? "Provider",
    },
    messages: r.messages.map((m) => ({ id: m.id, authorId: m.authorId, body: m.body, createdAt: m.createdAt.toISOString() })),
  }));
}

export async function replyToServiceRequest(userId: string, requestId: string, body: string) {
  const text = body.trim();
  if (text.length < 2) return { ok: false as const, error: "Reply is too short" };
  const row = await db.serviceRequest.findUnique({ where: { id: requestId }, include: { service: { include: { provider: true, shop: true } } } });
  if (!row) return { ok: false as const, error: "Request not found" };
  const ownerId = row.service.provider?.claimedById ?? row.service.shop?.ownerId ?? row.service.ownerId;
  const isOwner = ownerId === userId;
  const isRequester = row.userId === userId;
  if (!isOwner && !isRequester) return { ok: false as const, error: "Not your request" };
  if (row.status === "CLOSED") return { ok: false as const, error: "This request is closed" };
  const message = await db.serviceRequestMessage.create({ data: { requestId, authorId: userId, body: text.slice(0, 2000) } });
  await db.serviceRequest.update({ where: { id: requestId }, data: { status: isOwner ? "REPLIED" : row.status } });
  const recipient = isOwner ? row.userId : ownerId;
  if (recipient) await db.notification.create({ data: { userId: recipient, type: "SYSTEM", title: `New message — ${row.service.title}`, body: text.slice(0, 180), link: isOwner ? "/me/activity" : "/me/dashboard" } }).catch(() => {});
  return { ok: true as const, id: message.id };
}

export async function setServiceRequestStatus(userId: string, requestId: string, status: string) {
  const row = await db.serviceRequest.findUnique({
    where: { id: requestId },
    include: { service: { include: { provider: true, shop: true } } },
  });
  if (!row) return { ok: false as const, error: "Request not found" };
  const owns =
    row.service.ownerId === userId ||
    row.service.shop?.ownerId === userId ||
    row.service.provider?.claimedById === userId;
  if (!owns) return { ok: false as const, error: "Not your request" };
  const next = ["NEW", "REPLIED", "ACCEPTED", "CLOSED"].includes(status) ? status : "NEW";
  await db.serviceRequest.update({ where: { id: requestId }, data: { status: next } });
  // tell the requester
  if (row.userId && next !== row.status) {
    await db.notification.create({
      data: {
        userId: row.userId,
        type: "SYSTEM",
        title: `Your service request is now ${next.toLowerCase()}`,
        body: `${row.service.title} — status updated by the provider.`,
        link: "/me/activity",
      },
    }).catch(() => {});
  }
  return { ok: true as const, status: next };
}

// provider page entity resolver — works for BOTH shops and directory providers
export type ProviderPage = {
  kind: "SHOP" | "PROVIDER";
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  website: string;
  emoji: string;
  color?: string;
  type: string;
  location: string | null;
  contactEmail: string | null;
  status: string;
  verified: boolean;
  claimedBy: string | null;
  claimStatus: string | null;
  countrySlug: string;
  // shop extras
  deliveryNote: string | null;
  deliveryMode: string | null;
  deliveryAmount: number | null;
  listings?: number;
  lastSyncAt?: string | null;
  lastSyncStatus?: string | null;
};

export async function getProviderPage(countryId: string, slug: string): Promise<ProviderPage | null> {
  const provider = await db.provider.findFirst({
    where: { countryId, slug },
    include: { claimedBy: { select: { name: true } }, country: { select: { slug: true } } },
  });
  if (provider) {
    const listings = await db.listing.count({ where: { shop: { countryId, slug } } });
    return {
      kind: "PROVIDER",
      id: provider.id,
      slug: provider.slug,
      name: provider.name,
      tagline: null,
      description: provider.description,
      website: provider.website,
      emoji: provider.emoji,
      type: provider.type,
      location: provider.location,
      contactEmail: provider.contactEmail,
      status: provider.status,
      verified: provider.verifiedAt != null,
      claimedBy: provider.claimedBy?.name ?? null,
      claimStatus: provider.claimStatus,
      countrySlug: provider.country.slug,
      deliveryNote: null,
      deliveryMode: null,
      deliveryAmount: null,
      listings,
    };
  }
  const shop = await db.shop.findFirst({
    where: { countryId, slug },
    include: { country: { select: { slug: true } } },
  });
  if (!shop) return null;
  const listings = await db.listing.count({ where: { shopId: shop.id, status: "ACTIVE" } });
  return {
    kind: "SHOP",
    id: shop.id,
    slug: shop.slug,
    name: shop.name,
    tagline: shop.tagline,
    description: shop.tagline,
    website: shop.website,
    emoji: "🛒",
    color: shop.color,
    type: "SHOP",
    location: null,
    contactEmail: null,
    status: shop.status,
    verified: false,
    claimedBy: null,
    claimStatus: null,
    countrySlug: shop.country.slug,
    deliveryNote: shop.deliveryNote,
    deliveryMode: shop.deliveryMode,
    deliveryAmount: shop.deliveryAmount,
    listings,
    lastSyncAt: shop.lastSyncAt?.toISOString() ?? null,
    lastSyncStatus: shop.lastSyncStatus,
  };
}

// Market page payload — counts + latest services for the services tab
export async function getMarketServicesSnapshot() {
  const [total, byType] = await Promise.all([
    db.providerService.count({ where: { status: "ACTIVE" } }),
    db.providerService.groupBy({
      by: ["providerId"],
      where: { status: "ACTIVE", providerId: { not: null } },
      _count: { _all: true },
    }),
  ]);
  return { total, providers: byType.length };
}
