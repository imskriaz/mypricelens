import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isLang } from "@/lib/i18n";

// PATCH /api/me — profile updates.
//   { locale }      — UI language preference (en | bn)
//   { handle, bio, avatarEmoji, profilePublic } — public profile edits
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  try {
    const body = await req.json();
    const patch: Record<string, unknown> = {};

    if (body.role != null || body.grant != null || body.ungrant != null) {
      return NextResponse.json(
        { error: "Account capabilities are assigned automatically from approved shops, provider claims, and marketplace activity." },
        { status: 400 },
      );
    }

    if (body.locale != null) {
      const locale = String(body.locale);
      if (!isLang(locale)) return NextResponse.json({ error: "Unsupported language" }, { status: 400 });
      patch.locale = locale;
    }

    if (body.handle != null) {
      const handle = String(body.handle).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20);
      if (handle.length < 3) return NextResponse.json({ error: "Handle needs 3+ letters" }, { status: 400 });
      const taken = await db.user.findFirst({ where: { handle, NOT: { id: user.id } }, select: { id: true } });
      if (taken) return NextResponse.json({ error: "That handle is taken" }, { status: 400 });
      patch.handle = handle;
    }
    if (body.bio != null) patch.bio = String(body.bio).slice(0, 200);
    if (body.avatarEmoji != null) patch.avatarEmoji = String(body.avatarEmoji).slice(0, 8);
    if (body.profilePublic != null) patch.profilePublic = Boolean(body.profilePublic);

    if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    await db.user.update({ where: { id: user.id }, data: patch });
    return NextResponse.json({ ok: true, ...patch });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
