import { NextRequest, NextResponse } from "next/server";
import { canManageCountry, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { enqueueImportJob } from "@/lib/import-queue";
import { validatePublicInventoryUrl } from "@/lib/harvest/core/inventory";

function parseResult(raw: string | null): unknown {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const jobId = req.nextUrl.searchParams.get("jobId");
  if (!jobId) return NextResponse.json({ error: "jobId is required" }, { status: 400 });
  const job = await db.importJob.findFirst({ where: { id: jobId, operation: "PREVIEW" }, include: { shop: { select: { countryId: true } } } });
  if (!job) return NextResponse.json({ error: "Preview job not found" }, { status: 404 });
  if (!await canManageCountry(admin, job.shop.countryId)) return NextResponse.json({ error: "This shop is outside your country scope" }, { status: 403 });
  return NextResponse.json({ ok: job.status === "SUCCESS", status: job.status, result: parseResult(job.result), error: job.error });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  try {
    const body = await req.json();
    const url = String(body.url ?? "").trim();
    const shopId = String(body.shopId ?? "").trim();
    if (!url) return NextResponse.json({ error: "URL is required" }, { status: 400 });
    if (!shopId) return NextResponse.json({ error: "Shop is required" }, { status: 400 });
    if (url.length > 2_000) return NextResponse.json({ error: "URL is too long" }, { status: 400 });
    // Validate before persisting a worker job. The worker repeats its own
    // network checks, but rejecting private/link-local targets at the control
    // plane prevents unsafe URLs from waiting in the durable queue.
    const publicUrl = await validatePublicInventoryUrl(url);
    const rawSelectors = body.config?.selectors;
    const selectors = rawSelectors && typeof rawSelectors === "object" && !Array.isArray(rawSelectors)
      ? Object.fromEntries(Object.entries(rawSelectors).filter(([key, value]) =>
        ["name", "price", "unit", "brand", "url", "availability", "image"].includes(key) && typeof value === "string" && value.length <= 240))
      : {};
    const config = {
      selectors,
      itemSelector: typeof body.config?.itemSelector === "string" ? body.config.itemSelector.slice(0, 120) : undefined,
    };
    const shop = await db.shop.findUnique({ where: { id: shopId }, select: { id: true, countryId: true } });
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    if (!await canManageCountry(admin, shop.countryId)) return NextResponse.json({ error: "This shop is outside your country scope" }, { status: 403 });
    const { job } = await enqueueImportJob({ shopId, trigger: "MANUAL", operation: "PREVIEW", payload: { url: publicUrl, config } });
    return NextResponse.json({ ok: true, status: job.status, jobId: job.id }, { status: 202 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not fetch page" }, { status: 400 });
  }
}
