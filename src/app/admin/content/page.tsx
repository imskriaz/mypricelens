import { db } from "@/lib/db";
import { requireAdmin, getAdminCountryIds } from "@/lib/auth";
import { ContentManager } from "@/components/admin/content-manager";

export default async function AdminContentPage() {
  const admin = await requireAdmin(); if (!admin) return null;
  const countryIds = await getAdminCountryIds(admin); const countryFilter = countryIds ? { countryId: { in: countryIds } } : {};
  const [sources, articles, posts] = await Promise.all([
    db.articleSource.findMany({ where: countryFilter, include: { country: { select: { flag: true, name: true } } }, orderBy: { name: "asc" } }),
    db.harvestedArticle.findMany({ where: { source: countryFilter }, include: { source: { select: { name: true } } }, orderBy: { publishedAt: "desc" }, take: 200 }),
    db.communityPost.findMany({ where: countryFilter, include: { user: { select: { name: true, email: true } }, country: { select: { flag: true, name: true } } }, orderBy: { createdAt: "desc" }, take: 200 }),
  ]);
  return <ContentManager sources={sources.map((s) => ({ id: s.id, name: s.name, feedUrl: s.feedUrl, homepageUrl: s.homepageUrl, active: s.active, intervalHours: s.intervalHours, country: `${s.country.flag} ${s.country.name}`, lastStatus: s.lastStatus }))} articles={articles.map((a) => ({ id: a.id, title: a.title, summary: a.summary, url: a.url, status: a.status, publishedAt: a.publishedAt.toISOString(), source: a.source.name }))} posts={posts.map((p) => ({ id: p.id, kind: p.kind, title: p.title, body: p.body, status: p.status, createdAt: p.createdAt.toISOString(), author: p.user.name, country: `${p.country.flag} ${p.country.name}` }))} />;
}
