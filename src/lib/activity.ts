import { db } from "@/lib/db";
import { publishedPriceCutoff, PUBLISHED_PRICE_SOURCES } from "@/lib/price-provenance";
import { loadActivitySocial, publicActivityActor, visibleActivityActorWhere, type ActivitySocialSummary, type ActivityTargetType } from "@/lib/activity-social";

const activityUserSelect = {
  id: true, name: true, handle: true, avatarEmoji: true, active: true, profilePublic: true,
} as const;

export type PublicActivityItem = {
  id: string;
  kind: "price" | "report" | "comment" | "product" | "provider" | "service" | "offer" | "post" | "article";
  targetType: ActivityTargetType;
  targetId: string;
  actor: string;
  actorHref: string | null;
  title: string;
  detail: string;
  imageUrl?: string | null;
  proofHref?: string | null;
  href: string;
  emoji: string;
  occurredAt: Date;
  social: ActivitySocialSummary;
};

export async function getPublicActivity(
  countryId: string,
  countrySlug: string,
  currencySymbol: string,
  limit = 60,
  viewerId?: string,
  kinds?: PublicActivityItem["kind"][],
  focus?: { targetType: ActivityTargetType; targetId: string },
): Promise<PublicActivityItem[]> {
  const needs = (targetType: ActivityTargetType, ...sourceKinds: PublicActivityItem["kind"][]) =>
    (!focus || focus.targetType === targetType) && (!kinds || sourceKinds.some((kind) => kinds.includes(kind)));
  // Keep the existing source limits and final filtering: pushing a focus ID or
  // post subtype below `take` would change which older activities are returned.
  const [prices, reports, comments, products, providers, services, offers, posts, articles] = await Promise.all([
    needs("PRICE", "price") ? db.priceRecord.findMany({
      where: {
        source: { in: [...PUBLISHED_PRICE_SOURCES] },
        recordedAt: { gte: publishedPriceCutoff() },
        listing: { product: { countryId, status: "ACTIVE" }, status: "ACTIVE", shop: { status: "ACTIVE" } },
      },
      orderBy: { recordedAt: "desc" },
      take: limit,
      include: {
        listing: { include: { product: true, shop: true } },
        changes: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    }) : [],
    needs("REPORT", "report") ? db.userReport.findMany({
      where: { product: { countryId, status: "ACTIVE" }, user: { profilePublic: true, active: true } },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { product: true, user: { select: activityUserSelect }, shop: true },
    }) : [],
    needs("COMMENT", "comment") ? db.comment.findMany({
      where: { status: "VISIBLE", product: { countryId, status: "ACTIVE" }, ...visibleActivityActorWhere },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { product: true, user: { select: activityUserSelect }, actorShop: { include: { country: { select: { slug: true } } } }, actorProvider: { include: { country: { select: { slug: true } } } } },
    }) : [],
    needs("PRODUCT", "product") ? db.product.findMany({
      where: { countryId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { submitter: { select: activityUserSelect } },
    }) : [],
    needs("PROVIDER", "provider") ? db.provider.findMany({
      where: { countryId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { submitter: { select: activityUserSelect } },
    }) : [],
    needs("SERVICE", "service") ? db.providerService.findMany({
      where: {
        status: "ACTIVE",
        OR: [{ shop: { countryId, status: "ACTIVE" } }, { provider: { countryId, status: "ACTIVE" } }],
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { owner: { select: activityUserSelect }, shop: true, provider: true },
    }) : [],
    needs("OFFER", "offer") ? db.producerOffer.findMany({
      where: { countryId, producer: { active: true, profilePublic: true } },
      orderBy: { updatedAt: "desc" },
      take: limit,
      include: { producer: { select: activityUserSelect }, product: true },
    }) : [],
    needs("POST", "post", "article") ? db.communityPost.findMany({
      where: {
        countryId,
        status: "VISIBLE",
        user: { active: true },
        OR: [
          { actorType: "USER", user: { active: true, profilePublic: true } },
          { actorType: "SHOP", actorShop: { status: "ACTIVE" } },
          { actorType: "PROVIDER", actorProvider: { status: "ACTIVE" } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: { user: { select: activityUserSelect }, actorShop: { include: { country: { select: { slug: true } } } }, actorProvider: { include: { country: { select: { slug: true } } } } },
    }) : [],
    needs("ARTICLE", "article") ? db.harvestedArticle.findMany({
      where: { status: "VISIBLE", source: { countryId, active: true } },
      orderBy: { publishedAt: "desc" },
      take: limit,
      include: { source: true },
    }) : [],
  ]);

  const profileHref = (user: { handle: string | null; profilePublic: boolean; active: boolean } | null) =>
    user?.active && user.profilePublic && user.handle ? `/u/${user.handle}` : null;
  const publicName = (user: { name: string; profilePublic: boolean; active: boolean } | null, fallback: string) =>
    user?.active && user.profilePublic ? user.name : fallback;
  const items: PublicActivityItem[] = [];

  for (const row of prices) {
    const change = row.changes[0];
    items.push({
      id: `price-${row.id}`,
      kind: "price",
      targetType: "PRICE",
      targetId: row.id,
      actor: row.listing.shop.name,
      actorHref: `/${countrySlug}/community/${row.listing.shop.slug}`,
      title: `Updated ${row.listing.product.name}`,
      detail: change && change.oldPrice !== change.newPrice
        ? `${currencySymbol}${change.oldPrice.toLocaleString()} → ${currencySymbol}${change.newPrice.toLocaleString()} per ${row.listing.product.unit}${row.inStock ? "" : " · out of stock"}`
        : `${currencySymbol}${row.price.toLocaleString()} per ${row.listing.product.unit}${row.inStock ? "" : " · out of stock"}`,
      href: `/${countrySlug}/marketplace/products/${row.listing.product.slug}`,
      proofHref: change?.archiveUrl ?? change?.driveWebViewLink ?? (change?.screenshotPath || change?.screenshot ? `/api/proof/${change.id}` : null),
      emoji: row.listing.product.emoji,
      occurredAt: row.recordedAt,
      social: { comments: 0, reactions: { LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: [] },
    });
  }
  for (const row of reports) {
    items.push({
      id: `report-${row.id}`,
      kind: "report",
      targetType: "REPORT",
      targetId: row.id,
      actor: row.user.name,
      actorHref: profileHref(row.user),
      title: `Reported a price for ${row.product.name}`,
      detail: `${currencySymbol}${row.price.toLocaleString()} per ${row.product.unit}${row.shop ? ` · ${row.shop.name}` : row.location ? ` · ${row.location}` : ""}`,
      href: `/${countrySlug}/marketplace/products/${row.product.slug}`,
      emoji: row.user.avatarEmoji,
      occurredAt: row.createdAt,
      social: { comments: 0, reactions: { LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: [] },
    });
  }
  for (const row of comments) {
    const actor = publicActivityActor(row, countrySlug);
    items.push({
      id: `comment-${row.id}`,
      kind: "comment",
      targetType: "COMMENT",
      targetId: row.id,
      actor: actor.name,
      actorHref: actor.href,
      title: `Commented on ${row.product.name}`,
      detail: row.body,
      href: `/${countrySlug}/marketplace/products/${row.product.slug}#community`,
      emoji: actor.emoji,
      occurredAt: row.createdAt,
      social: { comments: 0, reactions: { LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: [] },
    });
  }
  for (const row of products) {
    items.push({
      id: `product-${row.id}`,
      kind: "product",
      targetType: "PRODUCT",
      targetId: row.id,
      actor: publicName(row.submitter, "MyPriceLens catalog"),
      actorHref: profileHref(row.submitter),
      title: `Added ${row.name}`,
      detail: `${row.brand ? `${row.brand} · ` : ""}${row.unit}`,
      href: `/${countrySlug}/marketplace/products/${row.slug}`,
      emoji: row.emoji,
      occurredAt: row.createdAt,
      social: { comments: 0, reactions: { LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: [] },
    });
  }
  for (const row of providers) {
    items.push({
      id: `provider-${row.id}`,
      kind: "provider",
      targetType: "PROVIDER",
      targetId: row.id,
      actor: publicName(row.submitter, "MyPriceLens community"),
      actorHref: profileHref(row.submitter),
      title: `Added provider ${row.name}`,
      detail: [row.type.replaceAll("_", " ").toLowerCase(), row.location].filter(Boolean).join(" · "),
      href: `/${countrySlug}/community/${row.slug}`,
      emoji: row.emoji,
      occurredAt: row.createdAt,
      social: { comments: 0, reactions: { LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: [] },
    });
  }
  for (const row of services) {
    const providerName = row.provider?.name ?? row.shop?.name ?? "Provider";
    items.push({
      id: `service-${row.id}`,
      kind: "service",
      targetType: "SERVICE",
      targetId: row.id,
      actor: publicName(row.owner, providerName),
      actorHref: profileHref(row.owner),
      title: `Listed ${row.title}`,
      detail: [providerName, row.area, row.rate ? `${currencySymbol}${row.rate.toLocaleString()} ${row.unit}` : row.rateNote].filter(Boolean).join(" · "),
      href: `/${countrySlug}/marketplace/services`,
      emoji: row.emoji,
      occurredAt: row.createdAt,
      social: { comments: 0, reactions: { LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: [] },
    });
  }
  for (const row of offers) {
    items.push({
      id: `offer-${row.id}`,
      kind: "offer",
      targetType: "OFFER",
      targetId: row.id,
      actor: row.producer.name,
      actorHref: profileHref(row.producer),
      title: row.status === "MATCHED" ? `Matched offer ${row.title}` : `Listed offer ${row.title}`,
      detail: `${row.quantity.toLocaleString()} ${row.unit} · ${currencySymbol}${row.askingPrice.toLocaleString()} per ${row.unit} · ${row.status.toLowerCase()}`,
      href: `/${countrySlug}/marketplace/offers/${row.id}`,
      emoji: row.product?.emoji ?? "🌾",
      occurredAt: row.status === "OPEN" ? row.createdAt : row.updatedAt,
      social: { comments: 0, reactions: { LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: [] },
    });
  }

  for (const row of posts) {
    const actor = publicActivityActor(row, countrySlug);
    const isArticle = row.kind === "ARTICLE";
    items.push({
      id: `post-${row.id}`,
      kind: isArticle ? "article" : "post",
      targetType: "POST",
      targetId: row.id,
      actor: actor.name,
      actorHref: actor.href,
      title: isArticle ? (row.title ?? "Community article") : "Shared a market update",
      detail: row.body,
      imageUrl: isArticle ? row.imageUrl : null,
      href: `/${countrySlug}/activity?view=articles#post-${row.id}`,
      emoji: actor.emoji,
      occurredAt: row.createdAt,
      social: { comments: 0, reactions: { LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: [] },
    });
  }

  for (const row of articles) {
    const actor = row.publisherName ?? row.source.name;
    items.push({
      id: `article-${row.id}`,
      kind: "article",
      targetType: "ARTICLE",
      targetId: row.id,
      actor,
      actorHref: row.publisherUrl ?? row.source.homepageUrl,
      title: row.title,
      detail: row.summary ?? `Collected from ${row.source.name}`,
      imageUrl: row.imageUrl,
      proofHref: row.url,
      href: row.url,
      emoji: "📰",
      occurredAt: row.publishedAt,
      social: { comments: 0, reactions: { LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 }, viewerReactions: [] },
    });
  }

  const visible = items
    .filter((item) => !kinds || kinds.includes(item.kind))
    .filter((item) => !focus || (item.targetType === focus.targetType && item.targetId === focus.targetId))
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    .slice(0, limit);
  const social = await loadActivitySocial(visible.map(({ targetType, targetId }) => ({ targetType, targetId })), viewerId);
  return visible.map((item) => ({ ...item, social: social.get(`${item.targetType}:${item.targetId}`) ?? item.social }));
}
