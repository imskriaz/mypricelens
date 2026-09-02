import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, resolveGuestUser } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";

// GET — visible comments for a product
export async function GET(req: NextRequest) {
  const productId = req.nextUrl.searchParams.get("productId");
  if (!productId) return NextResponse.json({ items: [] });
  const comments = await db.comment.findMany({
    where: { productId, status: "VISIBLE" },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { user: { select: { name: true } } },
  });
  return NextResponse.json({
    items: comments.map((c) => ({
      id: c.id,
      userName: c.user.name,
      body: c.body,
      createdAt: c.createdAt.toISOString(),
    })),
  });
}

// POST — add a comment. Guests supply name/email/phone/password and an
// account is created & they are signed in automatically.
export async function POST(req: NextRequest) {
  const config = await getSiteConfig();
  if (!config["community.commentsEnabled"]) {
    return NextResponse.json({ error: "Comments are disabled" }, { status: 403 });
  }

  let user = await getCurrentUser();
  try {
    const body = await req.json();
    const productId = String(body.productId ?? "");
    const text = String(body.body ?? "").trim();

    if (!productId) return NextResponse.json({ error: "Missing product" }, { status: 400 });
    if (text.length < 2) return NextResponse.json({ error: "Comment is too short" }, { status: 400 });
    if (text.length > 600) return NextResponse.json({ error: "Comment is too long (max 600)" }, { status: 400 });

    const product = await db.product.findUnique({ where: { id: productId } });
    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });

    if (!user) {
      if (!config["intake.guestAccounts"]) {
        return NextResponse.json({ error: "Sign in to comment" }, { status: 401 });
      }
      const guest = await resolveGuestUser(body, config["auth.otpDevDisplay"] !== "false");
      if (!guest.ok) {
        if ("otpRequired" in guest) {
          return NextResponse.json(
            { otpRequired: true, email: guest.email, devCode: guest.devCode, error: guest.error },
            { status: 200 }
          );
        }
        return NextResponse.json({ error: guest.error }, { status: guest.status });
      }
      user = { id: guest.user.id, name: guest.user.name, email: guest.user.email, role: guest.user.role, roles: guest.user.roles ?? [guest.user.role], phone: null, handle: null, avatarEmoji: "🙂", locale: "en" };
    }

    // basic rate limit: max 5 comments per user per product per hour
    const hourAgo = new Date(Date.now() - 3600_000);
    const recent = await db.comment.count({
      where: { userId: user.id, productId, createdAt: { gte: hourAgo } },
    });
    if (recent >= 5) {
      return NextResponse.json({ error: "You're commenting quickly — take a short break" }, { status: 429 });
    }

    const comment = await db.comment.create({
      data: { productId, userId: user.id, body: text },
      include: { user: { select: { name: true } } },
    });
    return NextResponse.json({
      ok: true,
      comment: { id: comment.id, userName: comment.user.name, body: comment.body, createdAt: comment.createdAt.toISOString() },
    });
  } catch {
    return NextResponse.json({ error: "Could not post comment" }, { status: 500 });
  }
}
