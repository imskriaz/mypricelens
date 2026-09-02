import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";

// POST — flag content (wrong price, spam, offensive comments…).
// Body: { targetType: PRODUCT|PRICE_REPORT|COMMENT|SHOP, targetId, reason, note? }
export async function POST(req: NextRequest) {
  const config = await getSiteConfig();
  if (!config["contentReports.enabled"]) {
    return NextResponse.json({ error: "Reporting is disabled" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const targetType = String(body.targetType ?? "").toUpperCase();
    const targetId = String(body.targetId ?? "");
    const reasonRaw = String(body.reason ?? "other");
    const reason = ["wrong_price", "spam", "offensive", "outdated", "other"].includes(reasonRaw) ? reasonRaw : "other";
    const note = String(body.note ?? "").trim().slice(0, 300) || null;

    if (!["PRODUCT", "PRICE_REPORT", "COMMENT", "SHOP"].includes(targetType)) {
      return NextResponse.json({ error: "Invalid report target" }, { status: 400 });
    }
    if (!targetId) return NextResponse.json({ error: "Missing target" }, { status: 400 });

    // validate the target exists
    const exists =
      targetType === "PRODUCT" ? await db.product.findUnique({ where: { id: targetId } })
      : targetType === "PRICE_REPORT" ? await db.userReport.findUnique({ where: { id: targetId } })
      : targetType === "COMMENT" ? await db.comment.findUnique({ where: { id: targetId } })
      : await db.shop.findUnique({ where: { id: targetId } });
    if (!exists) return NextResponse.json({ error: "Target not found" }, { status: 404 });

    const user = await getCurrentUser();

    // de-dup: same open report from the same user for the same target
    if (user) {
      const dup = await db.contentReport.findFirst({
        where: { reporterId: user.id, targetType, targetId, status: "OPEN" },
      });
      if (dup) return NextResponse.json({ ok: true, id: dup.id, duplicate: true });
    }

    const item = await db.contentReport.create({
      data: { reporterId: user?.id ?? null, targetType, targetId, reason, note },
    });
    return NextResponse.json({ ok: true, id: item.id });
  } catch {
    return NextResponse.json({ error: "Could not submit report" }, { status: 500 });
  }
}
