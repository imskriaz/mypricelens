import { db } from "@/lib/db";
import { ShopsTable } from "@/components/admin/shops-table";
import { ShopClaimsTable } from "@/components/admin/shop-claims-table";
import { requireAdmin, getAdminCountryIds } from "@/lib/auth";

export default async function AdminShopsPage() {
  const admin = await requireAdmin();
  if (!admin) return null;
  const countryIds = await getAdminCountryIds(admin);
  const countryFilter = countryIds ? { countryId: { in: countryIds } } : {};
  const shops = await db.shop.findMany({
    where: countryFilter,
    include: {
      country: { select: { flag: true, name: true } },
      listings: { where: { status: "ACTIVE" }, select: { id: true } },
    },
    orderBy: [{ country: { name: "asc" } }, { name: "asc" }],
  });
  const claims = await db.shopClaim.findMany({ where: { status: "PENDING", shop: countryFilter }, orderBy: { createdAt: "asc" }, include: { shop: { select: { name: true } }, user: { select: { name: true, email: true } } } });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold tracking-tight">Shops & update settings</h1>
        <p className="text-xs text-muted-foreground">
          Manage shop status, publishing preferences, and update schedules. Review each shop’s setup before publishing prices.
        </p>
      </div>
      <section className="space-y-2"><h2 className="text-sm font-bold uppercase tracking-wide">Pending ownership claims</h2><ShopClaimsTable claims={claims.map((c) => ({ id: c.id, shopId: c.shopId, shopName: c.shop.name, userName: c.user.name, userEmail: c.user.email, createdAt: c.createdAt.toISOString() }))} /></section>

      <ShopsTable
        shops={shops.map((s) => ({
          id: s.id,
          name: s.name,
          website: s.website,
          color: s.color,
          flag: s.country.flag,
          countryName: s.country.name,
          siteCategory: s.siteCategory,
          status: s.status,
          syncEnabled: s.syncEnabled,
          adapterMode: s.adapterMode,
          adapterKey: s.adapterKey,
          syncIntervalHours: s.syncIntervalHours,
          lastSyncAt: s.lastSyncAt ? s.lastSyncAt.toISOString() : null,
          lastSyncStatus: s.lastSyncStatus,
          listings: s.listings.length,
          fromSubmission: Boolean(s.sourceSubmissionId),
        }))}
      />
    </div>
  );
}
