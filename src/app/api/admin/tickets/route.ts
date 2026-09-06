import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const subject = String(body.subject ?? "").trim(); const email = String(body.email ?? "").trim(); const name = String(body.name ?? "").trim();
  if (subject.length < 2 || !email || !name) return NextResponse.json({ error: "Name, email and subject are required" }, { status: 400 });
  const ticket = await db.supportTicket.create({ data: { name: name.slice(0, 200), email: email.slice(0, 320), subject: subject.slice(0, 160), category: String(body.category ?? "QUESTION"), priority: String(body.priority ?? "NORMAL"), status: String(body.status ?? "OPEN"), source: String(body.source ?? "SUPPORT"), page: body.page ? String(body.page).slice(0, 200) : null } });
  return NextResponse.json({ ok: true, id: ticket.id });
}
