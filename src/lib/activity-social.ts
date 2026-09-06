import { db } from "@/lib/db";
import { PUBLISHED_PRICE_SOURCES, publishedPriceCutoff } from "@/lib/price-provenance";

export const ACTIVITY_TARGET_TYPES = ["PRICE", "REPORT", "COMMENT", "ACTIVITY_COMMENT", "PRODUCT", "PROVIDER", "SERVICE", "OFFER", "POST", "ARTICLE"] as const;
// A root activity comment is level 1; replies stop at level 8. Reactions remain
// available at every level. Bound ancestor reads even for malformed stored chains.
export const MAX_ACTIVITY_COMMENT_DEPTH = 8;
export const ACTIVITY_REACTIONS = ["LIKE", "HELPFUL", "INSIGHTFUL"] as const;
export type ActivityTargetType = (typeof ACTIVITY_TARGET_TYPES)[number];
export type ActivityReactionKind = (typeof ACTIVITY_REACTIONS)[number];
export type ActivityActorType = "USER" | "SHOP" | "PROVIDER";
export type ActivityActor = {
  type: ActivityActorType;
  id: string;
  name: string;
  emoji: string;
  href: string | null;
  countrySlug?: string | null;
};

export type ActivitySocialSummary = {
  comments: number;
  reactions: Record<ActivityReactionKind, number>;
  viewerReactions: ActivityReactionKind[];
};

const EMPTY_REACTIONS = (): Record<ActivityReactionKind, number> => ({ LIKE: 0, HELPFUL: 0, INSIGHTFUL: 0 });
const targetKey = (targetType: ActivityTargetType, targetId: string) => `${targetType}:${targetId}`;

type ActorRow = {
  actorType: string;
  user: { id: string; name: string; handle: string | null; avatarEmoji: string };
  actorShop: { id: string; name: string; slug: string; country?: { slug: string } } | null;
  actorProvider: { id: string; name: string; slug: string; emoji: string; country?: { slug: string } } | null;
};

export function publicActivityActor(row: ActorRow, countrySlug: string): ActivityActor {
  if (row.actorType === "SHOP" && row.actorShop) {
    const actorCountry = row.actorShop.country?.slug ?? countrySlug;
    return { type: "SHOP", id: row.actorShop.id, name: row.actorShop.name, emoji: "🏪", href: `/${actorCountry}/community/${row.actorShop.slug}`, countrySlug: actorCountry };
  }
  if (row.actorType === "PROVIDER" && row.actorProvider) {
    const actorCountry = row.actorProvider.country?.slug ?? countrySlug;
    return { type: "PROVIDER", id: row.actorProvider.id, name: row.actorProvider.name, emoji: row.actorProvider.emoji, href: `/${actorCountry}/community/${row.actorProvider.slug}`, countrySlug: actorCountry };
  }
  return { type: "USER", id: row.user.id, name: row.user.name, emoji: row.user.avatarEmoji, href: row.user.handle ? `/u/${row.user.handle}` : null, countrySlug: null };
}

export async function listActivityActors(userId: string, _countryId: string, _countrySlug: string): Promise<ActivityActor[]> {
  const [user, shops, providers] = await Promise.all([
    db.user.findFirst({ where: { id: userId, active: true, profilePublic: true }, select: { id: true, name: true, handle: true, avatarEmoji: true } }),
    db.shop.findMany({ where: { ownerId: userId, status: "ACTIVE" }, orderBy: [{ country: { name: "asc" } }, { name: "asc" }], select: { id: true, name: true, slug: true, country: { select: { slug: true } } } }),
    db.provider.findMany({ where: { claimedById: userId, claimStatus: "APPROVED", status: "ACTIVE" }, orderBy: [{ country: { name: "asc" } }, { name: "asc" }], select: { id: true, name: true, slug: true, emoji: true, country: { select: { slug: true } } } }),
  ]);
  return [
    ...(user ? [{ type: "USER" as const, id: user.id, name: user.name, emoji: user.avatarEmoji, href: user.handle ? `/u/${user.handle}` : null, countrySlug: null }] : []),
    ...shops.map((shop) => ({ type: "SHOP" as const, id: shop.id, name: shop.name, emoji: "🏪", href: `/${shop.country.slug}/community/${shop.slug}`, countrySlug: shop.country.slug })),
    ...providers.map((provider) => ({ type: "PROVIDER" as const, id: provider.id, name: provider.name, emoji: provider.emoji, href: `/${provider.country.slug}/community/${provider.slug}`, countrySlug: provider.country.slug })),
  ];
}

export async function resolveActivityActor(userId: string, countryId: string, actorTypeValue?: unknown, actorIdValue?: unknown, scope: "COUNTRY" | "GLOBAL" = "COUNTRY") {
  const type = String(actorTypeValue ?? "USER").toUpperCase() as ActivityActorType;
  const actorId = String(actorIdValue ?? "");
  if (type === "USER") {
    const user = await db.user.findFirst({ where: { id: userId, active: true, profilePublic: true }, select: { id: true } });
    return user ? { ok: true as const, data: { actorType: "USER", actorShopId: null, actorProviderId: null } } : { ok: false as const };
  }
  if (type === "SHOP") {
    const shop = await db.shop.findFirst({ where: { id: actorId, ownerId: userId, ...(scope === "COUNTRY" ? { countryId } : {}), status: "ACTIVE" }, select: { id: true } });
    return shop ? { ok: true as const, data: { actorType: "SHOP", actorShopId: shop.id, actorProviderId: null } } : { ok: false as const };
  }
  if (type === "PROVIDER") {
    const provider = await db.provider.findFirst({ where: { id: actorId, claimedById: userId, claimStatus: "APPROVED", ...(scope === "COUNTRY" ? { countryId } : {}), status: "ACTIVE" }, select: { id: true } });
    return provider ? { ok: true as const, data: { actorType: "PROVIDER", actorShopId: null, actorProviderId: provider.id } } : { ok: false as const };
  }
  return { ok: false as const };
}

export const visibleActivityActorWhere = {
  user: { active: true },
  OR: [
    { actorType: "USER", user: { active: true, profilePublic: true } },
    { actorType: "SHOP", actorShop: { status: "ACTIVE" } },
    { actorType: "PROVIDER", actorProvider: { status: "ACTIVE" } },
  ],
};

export function parseActivityTargetType(value: unknown): ActivityTargetType | null {
  const normalized = String(value ?? "").toUpperCase();
  return ACTIVITY_TARGET_TYPES.includes(normalized as ActivityTargetType) ? normalized as ActivityTargetType : null;
}

export function parseActivityReaction(value: unknown): ActivityReactionKind | null {
  const normalized = String(value ?? "").toUpperCase();
  return ACTIVITY_REACTIONS.includes(normalized as ActivityReactionKind) ? normalized as ActivityReactionKind : null;
}

async function resolveActivityTargetDepth(countryId: string, targetType: ActivityTargetType, targetId: string): Promise<number | null> {
  const visited = new Set<string>();
  let depth = 0;
  while (targetType === "ACTIVITY_COMMENT") {
    if (!targetId || depth >= MAX_ACTIVITY_COMMENT_DEPTH || visited.has(targetId)) return null;
    visited.add(targetId);
    const parent = await db.activityComment.findFirst({
      where: { id: targetId, status: "VISIBLE", ...visibleActivityActorWhere },
      select: { targetType: true, targetId: true },
    });
    if (!parent) return null;
    const parentType = parseActivityTargetType(parent.targetType);
    if (!parentType) return null;
    targetType = parentType;
    targetId = parent.targetId;
    depth += 1;
  }
  return await rootActivityTargetExists(countryId, targetType, targetId) ? depth : null;
}

export async function activityTargetExists(countryId: string, targetType: ActivityTargetType, targetId: string): Promise<boolean> {
  return await resolveActivityTargetDepth(countryId, targetType, targetId) !== null;
}

async function rootActivityTargetExists(countryId: string, targetType: Exclude<ActivityTargetType, "ACTIVITY_COMMENT">, targetId: string): Promise<boolean> {
  if (!targetId) return false;
  switch (targetType) {
    case "PRICE": return Boolean(await db.priceRecord.findFirst({
      where: {
        id: targetId,
        source: { in: [...PUBLISHED_PRICE_SOURCES] },
        recordedAt: { gte: publishedPriceCutoff() },
        listing: { status: "ACTIVE", shop: { status: "ACTIVE" }, product: { countryId, status: "ACTIVE" } },
      },
      select: { id: true },
    }));
    case "REPORT": return Boolean(await db.userReport.findFirst({
      where: { id: targetId, product: { countryId, status: "ACTIVE" }, user: { active: true, profilePublic: true } },
      select: { id: true },
    }));
    case "COMMENT": return Boolean(await db.comment.findFirst({
      where: { id: targetId, status: "VISIBLE", product: { countryId, status: "ACTIVE" }, ...visibleActivityActorWhere },
      select: { id: true },
    }));
    case "PRODUCT": return Boolean(await db.product.findFirst({ where: { id: targetId, countryId, status: "ACTIVE" }, select: { id: true } }));
    case "PROVIDER": return Boolean(await db.provider.findFirst({ where: { id: targetId, countryId, status: "ACTIVE" }, select: { id: true } }));
    case "SERVICE": return Boolean(await db.providerService.findFirst({
      where: { id: targetId, status: "ACTIVE", OR: [{ shop: { countryId, status: "ACTIVE" } }, { provider: { countryId, status: "ACTIVE" } }] },
      select: { id: true },
    }));
    case "OFFER": return Boolean(await db.producerOffer.findFirst({ where: { id: targetId, countryId, producer: { active: true, profilePublic: true } }, select: { id: true } }));
    case "POST": return Boolean(await db.communityPost.findFirst({ where: { id: targetId, countryId, status: "VISIBLE", ...visibleActivityActorWhere }, select: { id: true } }));
    case "ARTICLE": return Boolean(await db.harvestedArticle.findFirst({ where: { id: targetId, status: "VISIBLE", source: { countryId, active: true } }, select: { id: true } }));
  }
}

export async function loadActivitySocial(
  targets: { targetType: ActivityTargetType; targetId: string }[],
  viewerId?: string,
): Promise<Map<string, ActivitySocialSummary>> {
  const unique = [...new Map(targets.map((target) => [targetKey(target.targetType, target.targetId), target])).values()];
  const summaries = new Map<string, ActivitySocialSummary>();
  for (const target of unique) summaries.set(targetKey(target.targetType, target.targetId), { comments: 0, reactions: EMPTY_REACTIONS(), viewerReactions: [] });
  if (!unique.length) return summaries;
  const where = { OR: unique.map((target) => ({ targetType: target.targetType, targetId: target.targetId })) };
  const [comments, reactions, viewer] = await Promise.all([
    db.activityComment.groupBy({ by: ["targetType", "targetId"], where: { status: "VISIBLE", AND: [where, visibleActivityActorWhere] }, _count: { _all: true } }),
    db.activityReaction.groupBy({ by: ["targetType", "targetId", "kind"], where, _count: { _all: true } }),
    viewerId ? db.activityReaction.findMany({ where: { ...where, userId: viewerId }, select: { targetType: true, targetId: true, kind: true } }) : [],
  ]);
  for (const row of comments) {
    const summary = summaries.get(targetKey(row.targetType as ActivityTargetType, row.targetId));
    if (summary) summary.comments = row._count._all;
  }
  for (const row of reactions) {
    const summary = summaries.get(targetKey(row.targetType as ActivityTargetType, row.targetId));
    const kind = parseActivityReaction(row.kind);
    if (summary && kind) summary.reactions[kind] = row._count._all;
  }
  for (const row of viewer) {
    const summary = summaries.get(targetKey(row.targetType as ActivityTargetType, row.targetId));
    const kind = parseActivityReaction(row.kind);
    if (summary && kind && !summary.viewerReactions.includes(kind)) summary.viewerReactions.push(kind);
  }
  return summaries;
}

export async function getActivitySocialSummary(targetType: ActivityTargetType, targetId: string, viewerId?: string) {
  return (await loadActivitySocial([{ targetType, targetId }], viewerId)).get(targetKey(targetType, targetId))!;
}

export async function createCommunityPost(
  userId: string,
  countryId: string,
  countrySlug: string,
  bodyValue: unknown,
  actorType?: unknown,
  actorId?: unknown,
  options?: { kind?: unknown; title?: unknown; imageUrl?: unknown },
) {
  const body = String(bodyValue ?? "").trim();
  const kind = String(options?.kind ?? "POST").toUpperCase() === "ARTICLE" ? "ARTICLE" : "POST";
  const title = String(options?.title ?? "").trim();
  const imageUrl = String(options?.imageUrl ?? "").trim();
  if (body.length < 2) return { ok: false as const, error: kind === "ARTICLE" ? "Write an article body" : "Write at least 2 characters", status: 400 };
  if (body.length > (kind === "ARTICLE" ? 8000 : 800)) return { ok: false as const, error: kind === "ARTICLE" ? "Articles can be at most 8,000 characters" : "Updates can be at most 800 characters", status: 400 };
  if (kind === "ARTICLE" && (title.length < 3 || title.length > 140)) return { ok: false as const, error: "Article title must be 3–140 characters", status: 400 };
  if (imageUrl && (imageUrl.length > 1000 || !/^https?:\/\//i.test(imageUrl))) return { ok: false as const, error: "Image URL must start with http:// or https://", status: 400 };
  const actor = await resolveActivityActor(userId, countryId, actorType, actorId);
  if (!actor.ok) return { ok: false as const, error: "That posting identity is not available to your account", status: 403 };
  const since = new Date(Date.now() - 60_000);
  if (await db.communityPost.count({ where: { userId, createdAt: { gte: since } } }) >= 3) {
    return { ok: false as const, error: "You are posting quickly — wait a moment", status: 429 };
  }
  const post = await db.communityPost.create({
    data: { userId, countryId, body, kind, title: kind === "ARTICLE" ? title : null, imageUrl: imageUrl || null, ...actor.data },
    include: {
      user: { select: { id: true, name: true, handle: true, avatarEmoji: true } },
      actorShop: { select: { id: true, name: true, slug: true, country: { select: { slug: true } } } },
      actorProvider: { select: { id: true, name: true, slug: true, emoji: true, country: { select: { slug: true } } } },
    },
  });
  return { ok: true as const, post: { id: post.id, kind: post.kind, title: post.title, imageUrl: post.imageUrl, body: post.body, createdAt: post.createdAt, actor: publicActivityActor(post, countrySlug) } };
}

export async function addActivityComment(input: {
  userId: string;
  countryId: string;
  targetType: ActivityTargetType;
  targetId: string;
  body: unknown;
  countrySlug?: string;
  actorType?: unknown;
  actorId?: unknown;
}) {
  const body = String(input.body ?? "").trim();
  if (body.length < 2) return { ok: false as const, error: "Comment is too short", status: 400 };
  if (body.length > 600) return { ok: false as const, error: "Comment can be at most 600 characters", status: 400 };
  const actor = await resolveActivityActor(input.userId, input.countryId, input.actorType, input.actorId, "GLOBAL");
  if (!actor.ok) return { ok: false as const, error: "That commenting identity is not available to your account", status: 403 };
  const targetDepth = await resolveActivityTargetDepth(input.countryId, input.targetType, input.targetId);
  if (targetDepth === null) return { ok: false as const, error: "Activity item not found", status: 404 };
  if (targetDepth >= MAX_ACTIVITY_COMMENT_DEPTH) return { ok: false as const, error: "This conversation has reached its reply depth limit", status: 400 };
  const since = new Date(Date.now() - 60_000);
  if (await db.activityComment.count({ where: { userId: input.userId, createdAt: { gte: since } } }) >= 8) {
    return { ok: false as const, error: "You are commenting quickly — wait a moment", status: 429 };
  }
  const comment = await db.activityComment.create({
    data: { userId: input.userId, targetType: input.targetType, targetId: input.targetId, body, ...actor.data },
    include: {
      user: { select: { id: true, name: true, handle: true, avatarEmoji: true } },
      actorShop: { select: { id: true, name: true, slug: true, country: { select: { slug: true } } } },
      actorProvider: { select: { id: true, name: true, slug: true, emoji: true, country: { select: { slug: true } } } },
    },
  });
  return { ok: true as const, comment: { id: comment.id, body: comment.body, createdAt: comment.createdAt, actor: publicActivityActor(comment, input.countrySlug ?? "bd"), summary: { comments: 0, reactions: EMPTY_REACTIONS(), viewerReactions: [] as ActivityReactionKind[] } } };
}

export async function createProductComment(input: {
  userId: string;
  productId: string;
  body: unknown;
  actorType?: unknown;
  actorId?: unknown;
}) {
  const body = String(input.body ?? "").trim();
  if (body.length < 2) return { ok: false as const, error: "Comment is too short", status: 400 };
  if (body.length > 600) return { ok: false as const, error: "Comment is too long (max 600)", status: 400 };
  const product = await db.product.findFirst({
    where: { id: input.productId, status: "ACTIVE", country: { active: true } },
    select: { id: true, countryId: true, country: { select: { slug: true } } },
  });
  if (!product) return { ok: false as const, error: "Product not found", status: 404 };
  const actor = await resolveActivityActor(input.userId, product.countryId, input.actorType, input.actorId, "GLOBAL");
  if (!actor.ok) return { ok: false as const, error: "That commenting identity is not available to your account", status: 403 };
  const hourAgo = new Date(Date.now() - 3_600_000);
  if (await db.comment.count({ where: { userId: input.userId, productId: input.productId, createdAt: { gte: hourAgo } } }) >= 5) {
    return { ok: false as const, error: "You're commenting quickly — take a short break", status: 429 };
  }
  const comment = await db.comment.create({
    data: { productId: input.productId, userId: input.userId, body, ...actor.data },
    include: {
      user: { select: { id: true, name: true, handle: true, avatarEmoji: true } },
      actorShop: { select: { id: true, name: true, slug: true, country: { select: { slug: true } } } },
      actorProvider: { select: { id: true, name: true, slug: true, emoji: true, country: { select: { slug: true } } } },
    },
  });
  return {
    ok: true as const,
    comment: { id: comment.id, actor: publicActivityActor(comment, product.country.slug), body: comment.body, createdAt: comment.createdAt.toISOString() },
  };
}

export async function toggleActivityReaction(input: {
  userId: string;
  countryId: string;
  targetType: ActivityTargetType;
  targetId: string;
  kind: ActivityReactionKind;
  actorType?: unknown;
  actorId?: unknown;
}) {
  if (!await activityTargetExists(input.countryId, input.targetType, input.targetId)) return { ok: false as const, error: "Activity item not found", status: 404 };
  const actor = await resolveActivityActor(input.userId, input.countryId, input.actorType, input.actorId, "GLOBAL");
  if (!actor.ok) return { ok: false as const, error: "That reaction identity is not available to your account", status: 403 };
  const key = { targetType_targetId_userId_kind: { targetType: input.targetType, targetId: input.targetId, userId: input.userId, kind: input.kind } };
  const existing = await db.activityReaction.findUnique({ where: key });
  if (existing) {
    const sameActor = existing.actorType === actor.data.actorType
      && existing.actorShopId === actor.data.actorShopId
      && existing.actorProviderId === actor.data.actorProviderId;
    if (sameActor) await db.activityReaction.delete({ where: key });
    else await db.activityReaction.update({ where: key, data: actor.data });
  } else await db.activityReaction.create({
    data: {
      userId: input.userId,
      targetType: input.targetType,
      targetId: input.targetId,
      kind: input.kind,
      ...actor.data,
    },
  });
  return { ok: true as const, summary: await getActivitySocialSummary(input.targetType, input.targetId, input.userId) };
}

export async function listActivityComments(targetType: ActivityTargetType, targetId: string, countrySlug: string, take = 30, viewerId?: string) {
  const rows = await db.activityComment.findMany({
    where: { targetType, targetId, status: "VISIBLE", ...visibleActivityActorWhere },
    orderBy: { createdAt: "asc" },
    take: Math.min(60, Math.max(1, take)),
    include: {
      user: { select: { id: true, name: true, handle: true, avatarEmoji: true } },
      actorShop: { select: { id: true, name: true, slug: true, country: { select: { slug: true } } } },
      actorProvider: { select: { id: true, name: true, slug: true, emoji: true, country: { select: { slug: true } } } },
    },
  });
  const summaries = await loadActivitySocial(rows.map((row) => ({ targetType: "ACTIVITY_COMMENT", targetId: row.id })), viewerId);
  return rows.map((row) => ({ id: row.id, body: row.body, createdAt: row.createdAt, actor: publicActivityActor(row, countrySlug), summary: summaries.get(targetKey("ACTIVITY_COMMENT", row.id))! }));
}
