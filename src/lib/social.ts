// Social — community directory, public profiles and the follow graph.
// Only already-public signals are exposed (report counts, trust level,
// listed products). Email/phone NEVER appear on public profiles.
import { db } from "./db";
import { getReporterTrust, type CountryRow } from "./market";

export type CommunityMember = {
  id: string;
  handle: string | null;
  name: string;
  avatarEmoji: string;
  bio: string | null;
  reportCount: number;
  listedCount: number;
  followers: number;
  trust: { level: string; score: number } | null;
  countrySlugs: string[]; // where the member is active
  viewerFollows?: boolean;
};

export type PublicProfile = CommunityMember & {
  following: number;
  recentReports: {
    id: string;
    price: number;
    channel: string;
    storeName: string | null;
    location: string | null;
    createdAt: string;
    product: { slug: string; name: string; emoji: string; unit: string; countrySlug: string; currencySymbol: string };
  }[];
  viewerFollows: boolean;
};

const publicUserSelect = {
  id: true, handle: true, name: true, avatarEmoji: true, bio: true, profilePublic: true,
};

export async function getCommunityDirectory(
  countryId: string,
  opts: { q?: string; limit?: number; viewerId?: string | null } = {}
): Promise<CommunityMember[]> {
  const limit = opts.limit ?? 60;
  const q = (opts.q ?? "").trim().toLowerCase();

  // active reporters in this country + members with public profiles
  const [reportAgg, listedAgg, followerAgg] = await Promise.all([
    db.userReport.groupBy({
      by: ["userId"],
      where: { product: { countryId } },
      _count: { _all: true },
    }),
    db.product.groupBy({
      by: ["submittedById"],
      where: { countryId, submittedById: { not: null } },
      _count: { _all: true },
    }),
    db.follow.groupBy({ by: ["followingId"], _count: { _all: true } }),
  ]);
  const reportCount = new Map(reportAgg.map((r) => [r.userId, r._count._all]));
  const listedCount = new Map(listedAgg.map((r) => [r.submittedById!, r._count._all]));
  const followerCount = new Map(followerAgg.map((r) => [r.followingId, r._count._all]));

  // users who are active here OR own/have listings here
  const activeIds = new Set<string>([...reportCount.keys(), ...listedCount.keys()]);
  const users = await db.user.findMany({
    where: { active: true, profilePublic: true, id: { in: [...activeIds] } },
    select: publicUserSelect,
    orderBy: { name: "asc" },
  });

  const trust = await getReporterTrust({ id: countryId } as CountryRow).catch(() => null);

  const viewerFollows = opts.viewerId
    ? new Set((await db.follow.findMany({ where: { followerId: opts.viewerId, followingId: { in: users.map((u) => u.id) } }, select: { followingId: true } })).map((f) => f.followingId))
    : new Set<string>();

  let members: CommunityMember[] = users.map((u) => ({
    id: u.id,
    handle: u.handle,
    name: u.name,
    avatarEmoji: u.avatarEmoji,
    bio: u.bio,
    reportCount: reportCount.get(u.id) ?? 0,
    listedCount: listedCount.get(u.id) ?? 0,
    followers: followerCount.get(u.id) ?? 0,
    trust: trust?.get(u.id) ?? null,
    countrySlugs: [],
    viewerFollows: viewerFollows.has(u.id),
  }));
  members = members.filter((m) => m.reportCount + m.listedCount > 0);
  if (q) members = members.filter((m) => m.name.toLowerCase().includes(q) || (m.handle ?? "").includes(q));
  members.sort(
    (a, b) =>
      (b.trust?.score ?? 0) - (a.trust?.score ?? 0) ||
      b.reportCount - a.reportCount ||
      b.followers - a.followers
  );
  return members.slice(0, limit);
}

export async function getPublicProfile(
  handle: string,
  viewerId: string | null
): Promise<PublicProfile | null> {
  const user = await db.user.findFirst({
    where: { handle, active: true, profilePublic: true },
    select: { ...publicUserSelect, following: { select: { id: true } } },
  });
  if (!user) return null;

  const [reportAgg, listedAgg, followerAgg, followingAgg, recent, viewerFollow] =
    await Promise.all([
      db.userReport.count({ where: { userId: user.id } }),
      db.product.count({ where: { submittedById: user.id } }),
      db.follow.count({ where: { followingId: user.id } }),
      db.follow.count({ where: { followerId: user.id } }),
      db.userReport.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          product: {
            select: {
              slug: true, name: true, emoji: true, unit: true,
              country: { select: { slug: true, currencySymbol: true } },
            },
          },
        },
      }),
      viewerId
        ? db.follow.findUnique({ where: { followerId_followingId: { followerId: viewerId, followingId: user.id } } })
        : Promise.resolve(null),
    ]);

  // trust across any country — compute from all reports
  const allReports = await db.userReport.findMany({
    where: { userId: user.id },
    select: { price: true, product: { select: { id: true } } },
    take: 500,
  });
  const byProduct = new Map<string, number[]>();
  for (const r of allReports) {
    const arr = byProduct.get(r.product.id) ?? [];
    arr.push(r.price);
    byProduct.set(r.product.id, arr);
  }
  let agree = 0;
  let compared = 0;
  for (const prices of byProduct.values()) {
    if (prices.length < 2) continue;
    const counts = new Map<number, number>();
    for (const p of prices) counts.set(p, (counts.get(p) ?? 0) + 1);
    const mode = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    for (const p of prices) {
      compared++;
      if (Math.abs(p - mode) / mode <= 0.03) agree++;
    }
  }
  const score = compared ? Math.round((agree / compared) * 70 + Math.min(reportAgg, 30)) : Math.min(reportAgg, 30);
  const level = reportAgg >= 25 && score >= 80 ? "TOP" : reportAgg >= 10 && score >= 60 ? "TRUSTED" : reportAgg >= 3 ? "ACTIVE" : "NEW";

  return {
    id: user.id,
    handle: user.handle,
    name: user.name,
    avatarEmoji: user.avatarEmoji,
    bio: user.bio,
    reportCount: reportAgg,
    listedCount: listedAgg,
    followers: followerAgg,
    trust: { level, score: Math.min(100, score) },
    countrySlugs: [],
    following: followingAgg,
    viewerFollows: !!viewerFollow,
    recentReports: recent.map((r) => ({
      id: r.id,
      price: r.price,
      channel: r.channel,
      storeName: r.storeName,
      location: r.location,
      createdAt: r.createdAt.toISOString(),
      product: {
        slug: r.product.slug, name: r.product.name, emoji: r.product.emoji, unit: r.product.unit,
        countrySlug: r.product.country.slug, currencySymbol: r.product.country.currencySymbol,
      },
    })),
  };
}

export async function toggleFollow(
  followerId: string,
  followingHandle: string
): Promise<{ ok: true; following: boolean } | { ok: false; error: string }> {
  const target = await db.user.findFirst({ where: { handle: followingHandle, active: true } });
  if (!target) return { ok: false, error: "Member not found" };
  if (target.id === followerId) return { ok: false, error: "You can't follow yourself" };
  const existing = await db.follow.findUnique({
    where: { followerId_followingId: { followerId, followingId: target.id } },
  });
  if (existing) {
    await db.follow.delete({ where: { id: existing.id } });
    return { ok: true, following: false };
  }
  await db.follow.create({ data: { followerId, followingId: target.id } });
  // notify the followed member
  await db.notification.create({
    data: {
      userId: target.id,
      type: "SYSTEM",
      title: "You have a new follower",
      body: `Someone is now following your price activity. Your public profile: /u/${followingHandle}`,
      link: `/u/${followingHandle}`,
    },
  }).catch(() => {});
  return { ok: true, following: true };
}

// assign a unique handle when a user first goes public / edits their profile
export function suggestHandle(name: string, taken: (h: string) => boolean): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 14) || "member";
  let h = base;
  let i = 0;
  while (taken(h) && i < 20) {
    i++;
    h = `${base}${i}`;
  }
  return h;
}
