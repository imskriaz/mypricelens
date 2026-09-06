import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, isSuperAdmin } from "@/lib/auth";

// POST — change a user's role or active flag
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");
  if (!isSuperAdmin(admin) && ["promote", "demote", "promote_moderator", "promote_super_admin"].includes(action)) {
    return NextResponse.json({ error: "Only a super admin can change roles" }, { status: 403 });
  }

  if (id === admin.id && (action === "demote" || action === "disable")) {
    return NextResponse.json({ error: "You cannot demote or disable yourself" }, { status: 400 });
  }

  const data: Record<string, unknown> = {};
  if (action === "assign_country" || action === "unassign_country") {
    if (!isSuperAdmin(admin)) return NextResponse.json({ error: "Only a super admin can manage country assignments" }, { status: 403 });
    const countryId = String(body.countryId ?? "");
    if (!countryId) return NextResponse.json({ error: "countryId is required" }, { status: 400 });
    if (action === "assign_country") {
      const role = String(body.countryRole ?? "ADMIN");
      if (!["ADMIN", "MODERATOR"].includes(role)) return NextResponse.json({ error: "countryRole must be ADMIN or MODERATOR" }, { status: 400 });
      await db.adminCountry.upsert({ where: { userId_countryId: { userId: id, countryId } }, create: { userId: id, countryId, role }, update: { role } });
    } else {
      await db.adminCountry.deleteMany({ where: { userId: id, countryId } });
    }
    return NextResponse.json({ ok: true });
  }
  if (action === "promote") data.role = "ADMIN";
  else if (action === "promote_moderator") data.role = "MODERATOR";
  else if (action === "promote_super_admin") data.role = "SUPER_ADMIN";
  else if (action === "demote") data.role = "USER";
  else if (action === "enable") data.active = true;
  else if (action === "disable") data.active = false;
  else return NextResponse.json({ error: "action must be promote, promote_moderator, promote_super_admin, demote, enable or disable" }, { status: 400 });

  if (typeof data.role === "string") data.roles = JSON.stringify([data.role]);

  const user = await db.user.update({ where: { id }, data });
  return NextResponse.json({ ok: true, user: { id: user.id, role: user.role, active: user.active } });
}
