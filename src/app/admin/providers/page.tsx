import { db } from "@/lib/db";
import { requireAdmin, getAdminCountryIds } from "@/lib/auth";
import { ShopsTable } from "@/components/admin/shops-table";
import { ProviderDirectory } from "@/components/admin/provider-directory";
import { ShopClaimsTable } from "@/components/admin/shop-claims-table";

export default async function AdminProvidersPage() {
  const admin = await requireAdmin();
  if (!admin) return null;
  const countryIds = await getAdminCountryIds(admin);
  const countryFilter = countryIds ? { countryId: { in: countryIds } } : {};
  const [shops, providers, claims] = await Promise.all([
    db.shop.findMany({ where: countryFilter, include: { country: { select: { flag: true, name: true } }, listings: { where: { status: "ACTIVE" }, select: { id: true } } }, orderBy: [{ country: { name: "asc" } }, { name: "asc" }] }),
    db.provider.findMany({ where: countryFilter, orderBy: [{ claimStatus: "asc" }, { name: "asc" }], include: { country: { select: { flag: true } }, claimedBy: { select: { name: true, email: true } } } }),
    db.shopClaim.findMany({ where: { status: "PENDING", shop: countryFilter }, orderBy: { createdAt: "asc" }, include: { shop: { select: { name: true } }, user: { select: { name: true, email: true } } } }),
  ]);

  return <div className="space-y-6">
    <div><h1 className="text-lg font-bold tracking-tight">Providers & shops</h1><p className="text-xs text-muted-foreground">Manage every provider, shop, and ownership claim from one workspace. Click a record to edit all available fields; use filters and bulk actions for groups.</p></div>
    {claims.length ? <section className="space-y-3"><h2 className="text-sm font-bold uppercase tracking-wide">Ownership claims</h2><ShopClaimsTable claims={claims.map((claim) => ({ id: claim.id, shopId: claim.shopId, shopName: claim.shop.name, userName: claim.user.name, userEmail: claim.user.email, createdAt: claim.createdAt.toISOString() }))} /></section> : null}
    <section className="space-y-3"><h2 className="text-sm font-bold uppercase tracking-wide">Shops</h2><ShopsTable shops={shops.map((s) => ({ id: s.id, countryId: s.countryId, name: s.name, website: s.website, color: s.color, flag: s.country.flag, countryName: s.country.name, siteCategory: s.siteCategory, status: s.status, syncEnabled: s.syncEnabled, adapterMode: s.adapterMode, adapterKey: s.adapterKey, syncIntervalHours: s.syncIntervalHours, lastSyncAt: s.lastSyncAt?.toISOString() ?? null, lastSyncStatus: s.lastSyncStatus, listings: s.listings.length, fromSubmission: Boolean(s.sourceSubmissionId) }))} /></section>
    <section className="space-y-3"><h2 className="text-sm font-bold uppercase tracking-wide">Provider directory</h2><ProviderDirectory providers={providers.map((p) => ({ id: p.id, countryId: p.countryId, name: p.name, type: p.type, emoji: p.emoji, website: p.website, location: p.location, description: p.description, contactEmail: p.contactEmail, countryFlag: p.country.flag, verified: p.verifiedAt != null, claimStatus: p.claimStatus, claimedBy: p.claimedBy?.name ?? null, claimedByEmail: p.claimedBy?.email ?? null, status: p.status, slug: p.slug }))} /></section>
  </div>;
}
