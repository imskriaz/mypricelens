import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isLang } from "@/lib/i18n";

const ROLES = ["USER", "SHOP_OWNER", "PRODUCER", "ADMIN"];

// PATCH /api/me — profile updates.
//   { role }        — switch the ACTIVE role (must be one of the user's granted roles)
//   { grant }       — self-service role grant: become a shop owner / producer (never ADMIN)
//   { locale }      — UI language preference (en | bn)
//   { handle, bio, avatarEmoji, profilePublic } — public profile edits
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  try {
    const body = await req.json();
    const patch: Record<string, unknown> = {};

    // role switch (active role — must already be granted)
    if (body.role != null) {
      const role = String(body.role);
      if (!ROLES.includes(role)) return NextResponse.json({ error: "Invalid role" }, { status: 400 });
      const granted = user.roles.includes(role) || role === "USER";
      if (!granted) return NextResponse.json({ error: "You don't have that role yet — grant it first" }, { status: 400 });
      // leaving SHOP_OWNER as the active role does NOT ungrant it (multi-role!)
      patch.role = role;
    }

    // self-service grant — a shopper can become a shop owner / producer.
    // ADMIN is only ever granted by another admin (users table).
    if (body.grant != null) {
      const grant = String(body.grant);
      if (grant !== "SHOP_OWNER" && grant !== "PRODUCER") {
        return NextResponse.json({ error: "Only SHOP_OWNER and PRODUCER can be self-granted" }, { status: 400 });
      }
      const next = [...new Set([...user.roles, grant])];
      patch.roles = JSON.stringify(next);
      patch.role = grant; // activating the new role right away feels right
    }

    // ungrant (leave a role)
    if (body.ungrant != null) {
      const un = String(body.ungrant);
      if (un === "USER" || un === "ADMIN") return NextResponse.json({ error: "That role can't be removed" }, { status: 400 });
      const next = user.roles.filter((r) => r !== un);
      if (!next.length) next.push("USER");
      patch.roles = JSON.stringify([...new Set(next)]);
      if (user.role === un) patch.role = next[0];
      if (un === "SHOP_OWNER") {
        await db.shop.updateMany({ where: { ownerId: user.id }, data: { ownerId: null } });
      }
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
