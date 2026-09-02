import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";

// POST — public site feedback (ideas, bugs, praise). Guests can leave an
// optional email; signed-in users are linked automatically.
export async function POST(req: NextRequest) {
  const config = await getSiteConfig();
  if (!config["feedback.enabled"]) {
    return NextResponse.json({ error: "Feedback is disabled" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const message = String(body.message ?? "").trim();
    const kindRaw = String(body.kind ?? "IDEA").toUpperCase();
    const kind = ["IDEA", "BUG", "PRAISE", "OTHER"].includes(kindRaw) ? kindRaw : "OTHER";
    const email = String(body.email ?? "").trim().toLowerCase() || null;
    const page = String(body.page ?? "").trim().slice(0, 120) || null;

    if (message.length < 5) return NextResponse.json({ error: "Tell us a bit more (min 5 characters)" }, { status: 400 });
    if (message.length > 2000) return NextResponse.json({ error: "Message is too long (max 2000)" }, { status: 400 });
    if (email && !/^\S+@\S+\.\S+$/.test(email)) {
      return NextResponse.json({ error: "Enter a valid email or leave it empty" }, { status: 400 });
    }

    const user = await getCurrentUser();
    const item = await db.feedback.create({
      data: { userId: user?.id ?? null, email, kind, message, page },
    });
    return NextResponse.json({ ok: true, id: item.id });
  } catch {
    return NextResponse.json({ error: "Could not send feedback" }, { status: 500 });
  }
}
