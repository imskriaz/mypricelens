import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

// POST — change a user's role or active flag
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");

  if (id === admin.id && (action === "demote" || action === "disable")) {
    return NextResponse.json({ error: "You cannot demote or disable yourself" }, { status: 400 });
  }

  const data: Record<string, unknown> = {};
  if (action === "promote") data.role = "ADMIN";
  else if (action === "demote") data.role = "USER";
  else if (action === "enable") data.active = true;
  else if (action === "disable") data.active = false;
  else return NextResponse.json({ error: "action must be promote, demote, enable or disable" }, { status: 400 });

  const user = await db.user.update({ where: { id }, data });
  return NextResponse.json({ ok: true, user: { id: user.id, role: user.role, active: user.active } });
}
