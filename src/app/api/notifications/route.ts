import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { listNotifications } from "@/lib/notify";

// GET /api/notifications — recent notifications + unread count (header bell)
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ signedIn: false, items: [], unread: 0 });
  const data = await listNotifications(user.id);
  return NextResponse.json({ signedIn: true, ...data });
}

// POST /api/notifications — { action: "read" | "readAll", id? }
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  try {
    const body = await req.json();
    if (body.action === "read" && body.id) {
      await db.notification.updateMany({
        where: { id: String(body.id), userId: user.id, readAt: null },
        data: { readAt: new Date() },
      });
    } else if (body.action === "readAll") {
      await db.notification.updateMany({
        where: { userId: user.id, readAt: null },
        data: { readAt: new Date() },
      });
    } else if (body.action === "clear") {
      await db.notification.deleteMany({ where: { userId: user.id } });
    }
    const data = await listNotifications(user.id);
    return NextResponse.json({ ok: true, ...data });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
