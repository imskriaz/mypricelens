import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { checkImageSrc } from "@/lib/images";
import { invalidateMarketCache } from "@/lib/market";

// GET /api/admin/images — image health summary
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }
  const rows = await db.product.findMany({
    where: { imageUrl: { not: null } },
    select: { id: true, name: true, imageUrl: true, imageStatus: true, imageCheckedAt: true, imageSource: true },
  });
  return NextResponse.json({
    total: rows.length,
    ok: rows.filter((r) => r.imageStatus === "OK").length,
    broken: rows.filter((r) => r.imageStatus === "BROKEN").length,
    pending: rows.filter((r) => !r.imageStatus || r.imageStatus === "PENDING").length,
    samples: rows.slice(0, 50),
  });
}

// POST /api/admin/images — re-check every product image URL (fresh, bypasses
// the 24h cache) and update statuses. Bounded to keep the request fast.
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }

  let limit = 40;
  try {
    const body = await req.json();
    if (body && Number(body.limit) > 0) limit = Math.min(Number(body.limit), 120);
  } catch { /* default limit */ }

  const rows = await db.product.findMany({
    where: { imageUrl: { not: null } },
    select: { id: true, name: true, imageUrl: true, imageStatus: true },
    take: limit,
    orderBy: { imageCheckedAt: "asc" }, // oldest checked first
  });

  let ok = 0;
  let broken = 0;
  const details: { name: string; status: string; reason: string }[] = [];
  for (const row of rows) {
    const check = await checkImageSrc(row.imageUrl!, { fresh: true });
    const status = check.ok ? "OK" : "BROKEN";
    if (check.ok) ok += 1;
    else broken += 1;
    await db.product.update({
      where: { id: row.id },
      data: { imageStatus: status, imageCheckedAt: new Date() },
    });
    if (details.length < 30) {
      details.push({ name: row.name, status, reason: check.reason ?? "" });
    }
  }

  invalidateMarketCache();
  return NextResponse.json({ checked: rows.length, ok, broken, details });
}
