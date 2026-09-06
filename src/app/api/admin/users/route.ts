import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isSuperAdmin, requireAdmin } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin || !isSuperAdmin(admin)) return NextResponse.json({ error: "Super admin required" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const name = String(body.name ?? "").trim().slice(0, 100); const email = String(body.email ?? "").trim().toLowerCase().slice(0, 254); const role = String(body.role ?? "USER");
  if (!name || !email) return NextResponse.json({ error: "Name and email are required" }, { status: 400 });
  if (!["USER", "MODERATOR", "ADMIN", "SUPER_ADMIN"].includes(role)) return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  try { const user = await db.user.create({ data: { name, email, phone: String(body.phone ?? "").trim().slice(0, 40) || null, role, roles: JSON.stringify([role]), active: body.active !== false } }); return NextResponse.json({ ok: true, id: user.id }, { status: 201 }); }
  catch { return NextResponse.json({ error: "A user with that email already exists" }, { status: 409 }); }
}
