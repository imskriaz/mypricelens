import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, resolveGuestUser } from "@/lib/auth";
import { getSiteConfig, isOtpDevDisplayEnabled } from "@/lib/config";
import { createProductComment, publicActivityActor, visibleActivityActorWhere } from "@/lib/activity-social";

// GET — visible comments for a product
export async function GET(req: NextRequest) {
  const productId = req.nextUrl.searchParams.get("productId");
  if (!productId) return NextResponse.json({ items: [] });
  const product = await db.product.findFirst({ where: { id: productId, status: "ACTIVE", country: { active: true } }, select: { country: { select: { slug: true } } } });
  if (!product) return NextResponse.json({ items: [] });
  const comments = await db.comment.findMany({
    where: { productId, status: "VISIBLE", ...visibleActivityActorWhere },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      user: { select: { id: true, name: true, handle: true, avatarEmoji: true } },
      actorShop: { select: { id: true, name: true, slug: true, country: { select: { slug: true } } } },
      actorProvider: { select: { id: true, name: true, slug: true, emoji: true, country: { select: { slug: true } } } },
    },
  });
  return NextResponse.json({
    items: comments.map((c) => ({
      id: c.id,
      userName: publicActivityActor(c, product.country.slug).name,
      actor: publicActivityActor(c, product.country.slug),
      body: c.body,
      createdAt: c.createdAt.toISOString(),
    })),
  });
}

// POST — add a comment. Guests confirm email ownership before resubmitting
// with a signed-in session; no comment or account is created before verification.
export async function POST(req: NextRequest) {
  const config = await getSiteConfig();
  if (!config["community.commentsEnabled"]) {
    return NextResponse.json({ error: "Comments are disabled" }, { status: 403 });
  }

  let user = await getCurrentUser();
  try {
    const body = await req.json();
    const productId = String(body.productId ?? "");

    if (!productId) return NextResponse.json({ error: "Missing product" }, { status: 400 });

    if (!user) {
      if (!config["intake.guestAccounts"]) {
        return NextResponse.json({ error: "Sign in to comment" }, { status: 401 });
      }
      const guest = await resolveGuestUser(body, isOtpDevDisplayEnabled(config, process.env.NODE_ENV, body.email));
      if (!guest.ok) {
        if ("otpRequired" in guest) {
          return NextResponse.json(
            { otpRequired: true, email: guest.email, devCode: guest.devCode, error: guest.error },
            { status: 200 }
          );
        }
        return NextResponse.json({ error: guest.error }, { status: guest.status });
      }
      user = { id: guest.user.id, name: guest.user.name, email: guest.user.email, role: guest.user.role, roles: guest.user.roles ?? [guest.user.role], capabilities: { shopOwner: false, claimedProvider: false, producer: false }, phone: null, handle: null, avatarEmoji: "🙂", locale: "en" };
    }

    const result = await createProductComment({ userId: user.id, productId, body: body.body, actorType: body.actorType, actorId: body.actorId });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({
      ok: true,
      comment: { ...result.comment, userName: result.comment.actor.name },
    });
  } catch {
    return NextResponse.json({ error: "Could not post comment" }, { status: 500 });
  }
}
