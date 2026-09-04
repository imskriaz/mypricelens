import { db } from "@/lib/db";

export type PublicActivityItem = {
  id: string;
  kind: "price" | "report" | "comment" | "product" | "provider" | "service" | "offer";
  actor: string;
  actorHref: string | null;
  title: string;
  detail: string;
  href: string;
  emoji: string;
  occurredAt: Date;
};

export async function getPublicActivity(
  countryId: string,
  countrySlug: string,
  currencySymbol: string,
  limit = 60,
): Promise<PublicActivityItem[]> {
  const [prices, reports, comments, products, providers, services, offers] = await Promise.all([
    db.priceRecord.findMany({
      where: { listing: { product: { countryId }, status: "ACTIVE" } },
      orderBy: { recordedAt: "desc" },
      take: 24,
      include: { listing: { include: { product: true, shop: true } } },
    }),
    db.userReport.findMany({
      where: { product: { countryId, status: "ACTIVE" }, user: { profilePublic: true, active: true } },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { product: true, user: true, shop: true },
    }),
    db.comment.findMany({
      where: { status: "VISIBLE", product: { countryId, status: "ACTIVE" }, user: { profilePublic: true, active: true } },
      orderBy: { createdAt: "desc" },
      take: 16,
      include: { product: true, user: true },
    }),
    db.product.findMany({
      where: { countryId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      take: 12,
      include: { submitter: true },
    }),
    db.provider.findMany({
      where: { countryId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      take: 12,
      include: { submitter: true },
    }),
    db.providerService.findMany({
      where: {
        status: "ACTIVE",
        OR: [{ shop: { countryId } }, { provider: { countryId } }],
      },
      orderBy: { createdAt: "desc" },
      take: 12,
      include: { owner: true, shop: true, provider: true },
    }),
    db.producerOffer.findMany({
      where: { countryId },
      orderBy: { updatedAt: "desc" },
      take: 16,
      include: { producer: true, product: true },
    }),
  ]);

  const profileHref = (user: { handle: string | null; profilePublic: boolean } | null) =>
    user?.profilePublic && user.handle ? `/u/${user.handle}` : null;
  const items: PublicActivityItem[] = [];

  for (const row of prices) {
    items.push({
      id: `price-${row.id}`,
      kind: "price",
      actor: row.listing.shop.name,
      actorHref: `/${countrySlug}/community/${row.listing.shop.slug}`,
      title: `Updated ${row.listing.product.name}`,
      detail: `${currencySymbol}${row.price.toLocaleString()} per ${row.listing.product.unit}${row.inStock ? "" : " · out of stock"}`,
      href: `/${countrySlug}/marketplace/products/${row.listing.product.slug}`,
      emoji: row.listing.product.emoji,
      occurredAt: row.recordedAt,
    });
  }
  for (const row of reports) {
    items.push({
      id: `report-${row.id}`,
      kind: "report",
      actor: row.user.name,
      actorHref: profileHref(row.user),
      title: `Reported a price for ${row.product.name}`,
      detail: `${currencySymbol}${row.price.toLocaleString()} per ${row.product.unit}${row.shop ? ` · ${row.shop.name}` : row.location ? ` · ${row.location}` : ""}`,
      href: `/${countrySlug}/marketplace/products/${row.product.slug}`,
      emoji: row.user.avatarEmoji,
      occurredAt: row.createdAt,
    });
  }
  for (const row of comments) {
    items.push({
      id: `comment-${row.id}`,
      kind: "comment",
      actor: row.user.name,
      actorHref: profileHref(row.user),
      title: `Commented on ${row.product.name}`,
      detail: row.body,
      href: `/${countrySlug}/marketplace/products/${row.product.slug}#community`,
      emoji: row.user.avatarEmoji,
      occurredAt: row.createdAt,
    });
  }
  for (const row of products) {
    items.push({
      id: `product-${row.id}`,
      kind: "product",
      actor: row.submitter?.profilePublic ? row.submitter.name : "PriceLens catalog",
      actorHref: profileHref(row.submitter),
      title: `Added ${row.name}`,
      detail: `${row.brand ? `${row.brand} · ` : ""}${row.unit}`,
      href: `/${countrySlug}/marketplace/products/${row.slug}`,
      emoji: row.emoji,
      occurredAt: row.createdAt,
    });
  }
  for (const row of providers) {
    items.push({
      id: `provider-${row.id}`,
      kind: "provider",
      actor: row.submitter?.profilePublic ? row.submitter.name : "PriceLens community",
      actorHref: profileHref(row.submitter),
      title: `Added provider ${row.name}`,
      detail: [row.type.replaceAll("_", " ").toLowerCase(), row.location].filter(Boolean).join(" · "),
      href: `/${countrySlug}/community/${row.slug}`,
      emoji: row.emoji,
      occurredAt: row.createdAt,
    });
  }
  for (const row of services) {
    const providerName = row.provider?.name ?? row.shop?.name ?? "Provider";
    items.push({
      id: `service-${row.id}`,
      kind: "service",
      actor: row.owner?.profilePublic ? row.owner.name : providerName,
      actorHref: profileHref(row.owner),
      title: `Listed ${row.title}`,
      detail: [providerName, row.area, row.rate ? `${currencySymbol}${row.rate.toLocaleString()} ${row.unit}` : row.rateNote].filter(Boolean).join(" · "),
      href: `/${countrySlug}/marketplace/services`,
      emoji: row.emoji,
      occurredAt: row.createdAt,
    });
  }
  for (const row of offers) {
    items.push({
      id: `offer-${row.id}`,
      kind: "offer",
      actor: row.producer.name,
      actorHref: profileHref(row.producer),
      title: row.status === "MATCHED" ? `Matched offer ${row.title}` : `Listed offer ${row.title}`,
      detail: `${row.quantity.toLocaleString()} ${row.unit} · ${currencySymbol}${row.askingPrice.toLocaleString()} per ${row.unit} · ${row.status.toLowerCase()}`,
      href: `/${countrySlug}/marketplace/offers/${row.id}`,
      emoji: row.product?.emoji ?? "🌾",
      occurredAt: row.status === "OPEN" ? row.createdAt : row.updatedAt,
    });
  }

  return items.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime()).slice(0, limit);
}
