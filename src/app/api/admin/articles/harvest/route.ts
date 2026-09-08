import { NextResponse } from "next/server";
import { getAdminCountryIds, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { enqueueImportJob } from "@/lib/import-queue";

export async function POST() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const countryIds = await getAdminCountryIds(admin);
  const shop = await db.shop.findFirst({ where: { status: "ACTIVE", adapterMode: "live", ...(countryIds ? { countryId: { in: countryIds } } : {}) }, orderBy: { name: "asc" }, select: { id: true } });
  if (!shop) return NextResponse.json({ error: "No active importer shop is available in your scope" }, { status: 409 });
  const queued = await enqueueImportJob({ shopId: shop.id, trigger: "MANUAL", operation: "ARTICLE_HARVEST", payload: { force: true } });
  return NextResponse.json({ ok: true, jobId: queued.job.id, status: queued.job.status, deduplicated: queued.deduplicated }, { status: 202 });
}
