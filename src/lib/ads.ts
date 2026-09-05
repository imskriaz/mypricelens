// Ads — every public placement can serve one ACTIVE ad. Public "Advertise
// here" buttons open a contact modal that creates a PENDING ad (plus an
// admin bell notification); /admin/ads manages approval, pause and views
// performance. Impressions are counted when the slot serves an ad; clicks
// go through /api/ads/click (which also redirects to the target).
import { db } from "./db";

export const AD_PLACEMENTS = [
  { key: "products-top", label: "Products — sidebar first slot" },
  { key: "products-mid", label: "Products — sidebar second slot" },
  { key: "product-aside", label: "Product page — aside" },
  { key: "cart-aside", label: "Cart — aside" },
  { key: "trends-mid", label: "Trends, activity and people — sidebar" },
  { key: "market-top", label: "Services and offers — sidebar" },
  { key: "providers-mid", label: "Community — sidebar" },
  { key: "home-mid", label: "Home and shared pages — sidebar" },
] as const;

export type AdPlacement = (typeof AD_PLACEMENTS)[number]["key"];
export type AdRow = {
  id: string;
  placement: string;
  title: string;
  body: string | null;
  ctaLabel: string;
  link: string;
  status: string;
  impressions: number;
  clicks: number;
};

// fetch the active ad for a placement + count the impression (fetch = view)
export async function serveAd(placement: AdPlacement): Promise<AdRow | null> {
  const row = await db.ad.findFirst({
    where: { placement, status: "ACTIVE" },
    orderBy: { updatedAt: "desc" },
  });
  if (!row) return null;
  await db.ad
    .update({ where: { id: row.id }, data: { impressions: { increment: 1 } } })
    .catch(() => {});
  return {
    id: row.id, placement: row.placement, title: row.title, body: row.body,
    ctaLabel: row.ctaLabel, link: row.link, status: row.status,
    impressions: row.impressions, clicks: row.clicks,
  };
}

export async function clickAd(id: string): Promise<AdRow | null> {
  const row = await db.ad.findUnique({ where: { id } });
  if (!row || row.status !== "ACTIVE") return null;
  await db.ad.update({ where: { id }, data: { clicks: { increment: 1 } } }).catch(() => {});
  return {
    id: row.id, placement: row.placement, title: row.title, body: row.body,
    ctaLabel: row.ctaLabel, link: row.link, status: row.status,
    impressions: row.impressions, clicks: row.clicks,
  };
}

// public "submit an ad" — lands in the admin queue with contact info
export async function submitAd(input: {
  placement: string;
  title: string;
  body?: string;
  link?: string;
  ctaLabel?: string;
  contactName: string;
  contactEmail: string;
  contactPhone?: string;
  note?: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!input.title || input.title.length < 3) return { ok: false, error: "Give the ad a title" };
  if (!/^\S+@\S+\.\S+$/.test(input.contactEmail)) return { ok: false, error: "Enter a valid contact email" };
  if (!AD_PLACEMENTS.some((p) => p.key === input.placement)) return { ok: false, error: "Unknown placement" };
  const row = await db.ad.create({
    data: {
      placement: input.placement,
      title: input.title.slice(0, 120),
      body: input.body?.slice(0, 400) ?? null,
      link: input.link?.slice(0, 300) ?? "#",
      ctaLabel: input.ctaLabel?.slice(0, 40) || "Learn more",
      contactName: input.contactName,
      contactEmail: input.contactEmail,
      contactPhone: input.contactPhone ?? null,
      note: input.note?.slice(0, 600) ?? null,
      status: "PENDING",
    },
  });
  return { ok: true, id: row.id };
}
