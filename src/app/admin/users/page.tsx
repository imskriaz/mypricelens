import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { UsersTable } from "@/components/admin/users-table";

export default async function AdminUsersPage() {
  const me = await getCurrentUser();
  const users = await db.user.findMany({
    orderBy: { createdAt: "asc" },
    include: {
      reports: { select: { id: true } },
      listedProducts: { select: { id: true } },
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
        }))}
        meId={me?.id ?? ""}
      />
    </div>
  );
}
