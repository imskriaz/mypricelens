import { NextRequest, NextResponse } from "next/server";
import { submitAd } from "@/lib/ads";
import { db } from "@/lib/db";

// POST /api/ads/submit — public "Advertise here" contact modal → PENDING ad
// + admin bell notification
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const result = await submitAd({
    placement: String(body.placement ?? ""),
    title: String(body.title ?? ""),
    body: String(body.body ?? ""),
    link: String(body.link ?? ""),
    ctaLabel: String(body.ctaLabel ?? ""),
    contactName: String(body.contactName ?? ""),
    contactEmail: String(body.contactEmail ?? ""),
    contactPhone: body.contactPhone ? String(body.contactPhone) : undefined,
    note: String(body.note ?? ""),
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  // notify admins
  const admins = await db.user.findMany({ where: { active: true, roles: { contains: "ADMIN" } }, select: { id: true } });
  await Promise.all(
    admins.map((a) =>
      db.notification
        .create({
          data: {
            userId: a.id,
            type: "SYSTEM",
            title: "New ad request",
            body: `${String(body.contactName ?? "Someone")} wants the "${String(body.placement ?? "")}" placement — review it in /admin/ads.`,
            link: "/admin/ads",
          },
        })
        .catch(() => {})
    )
  );
  return NextResponse.json({ ok: true, id: result.id });
}
