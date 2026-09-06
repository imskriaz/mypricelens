import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isSuperAdmin } from "@/lib/auth";
import { UsersTable } from "@/components/admin/users-table";

export default async function AdminUsersPage() {
  const me = await getCurrentUser();
  if (!me || !isSuperAdmin(me)) {
    return <div className="rounded-xl border bg-card p-6"><h1 className="font-semibold">Super admin access required</h1><p className="mt-1 text-sm text-muted-foreground">Only super admins can manage platform roles and country assignments.</p></div>;
  }
  const users = await db.user.findMany({
    orderBy: { createdAt: "asc" },
    include: {
      reports: { select: { id: true } },
      listedProducts: { select: { id: true } },
      adminCountries: { include: { country: { select: { slug: true } } } },
    },
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold tracking-tight">Users</h1>
        <p className="text-xs text-muted-foreground">
          Community members and admins. Community reporters keep their own identity — their prices stay separate
          from provider data by design.
        </p>
      </div>
      <UsersTable
        users={users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          phone: u.phone,
          role: u.role,
          active: u.active,
          createdAt: u.createdAt.toISOString(),
          reports: u.reports.length,
          products: u.listedProducts.length,
          countries: u.adminCountries.map((a) => `${a.country.slug}:${a.role}`),
        }))}
        meId={me?.id ?? ""}
      />
    </div>
  );
}
