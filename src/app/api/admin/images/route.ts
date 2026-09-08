import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminCountryIds, requireAdmin } from "@/lib/auth";
import { enqueueImportJob } from "@/lib/import-queue";

// GET /api/admin/images — image health summary
export async function GET() {
  const user = await requireAdmin();
  if (!user) {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }
  const countryIds = await getAdminCountryIds(user);
  const rows = await db.product.findMany({
    where: { imageUrl: { not: null }, ...(countryIds ? { countryId: { in: countryIds } } : {}) },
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

// POST /api/admin/images — queue checks on standalone import workers. The web
// request never contacts provider URLs or performs importer writes itself.
export async function POST(req: NextRequest) {
  const user = await requireAdmin();
  if (!user) {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }

  let limit = 40;
  try {
    const body = await req.json();
    if (body && Number(body.limit) > 0) limit = Math.min(Number(body.limit), 120);
  } catch { /* default limit */ }

  const countryIds = await getAdminCountryIds(user);
  const countries = await db.country.findMany({ where: countryIds ? { id: { in: countryIds } } : {}, select: { id: true, shops: { where: { status: "ACTIVE", adapterMode: "live" }, select: { id: true }, take: 1 } } });
  const jobs: { id: string; countryId: string; status: string; deduplicated: boolean }[] = [];
  for (const country of countries) {
    const shopId = country.shops[0]?.id;
    if (!shopId) continue;
    const queued = await enqueueImportJob({ shopId, trigger: "MANUAL", operation: "IMAGE_AUDIT", payload: { countryId: country.id, limit } });
    jobs.push({ id: queued.job.id, countryId: country.id, status: queued.job.status, deduplicated: queued.deduplicated });
  }
  if (!jobs.length) return NextResponse.json({ error: "No active importer shop is available in your country scope" }, { status: 409 });
  return NextResponse.json({ queued: true, checked: 0, ok: 0, broken: 0, details: [], jobs }, { status: 202 });
}
