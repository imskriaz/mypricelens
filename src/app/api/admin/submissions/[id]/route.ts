import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";
import { slugify } from "@/lib/matching";
import { runShopSync } from "@/lib/sync";
import { invalidateMarketCache } from "@/lib/market";

// POST — approve or reject a public source submission.
// Approving creates a Shop (linked to the submission) with a simulation adapter,
// optionally runs the first sync immediately (deterministic catalog build).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");
  const reviewNote = body.reviewNote ? String(body.reviewNote).slice(0, 300) : null;
  const runFirstSync = Boolean(body.runFirstSync);

  const submission = await db.sourceSubmission.findUnique({ where: { id }, include: { country: true } });
  if (!submission) return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  if (submission.status !== "PENDING") {
    return NextResponse.json({ error: `Submission already ${submission.status}` }, { status: 409 });
  }

  if (action === "reject") {
    await db.sourceSubmission.update({
      where: { id },
      data: { status: "REJECTED", reviewNote: reviewNote ?? "Rejected", reviewedAt: new Date() },
    });
    return NextResponse.json({ ok: true, status: "REJECTED" });
  }

  if (action !== "approve") {
    return NextResponse.json({ error: "action must be approve or reject" }, { status: 400 });
  }

  const config = await getSiteConfig();
  const autoActivate = Boolean(config["intake.autoApproveShops"]);
  // "Run first sync immediately" implies activation — syncing a PENDING shop is pointless.
  const activate = autoActivate || runFirstSync;

  // provider-directory submissions (manufacturer / transport / wholesale / farm)
  // approve into the Provider model — shown on /:country/providers under its tab.
  if (submission.providerType !== "SHOP") {
    const emoji =
      submission.providerType === "MANUFACTURER" ? "🏭" :
      submission.providerType === "TRANSPORT" ? "🚚" :
      submission.providerType === "FARM" ? "🌾" : "📦";

    const provider = await db.provider.create({
      data: {
        countryId: submission.countryId,
        type: submission.providerType,
        name: submission.siteName,
        website: submission.siteUrl || "",
        description: submission.dataNotes,
        location: submission.notes?.replace(/^location:\s*/i, "") ?? null,
        emoji,
        status: "ACTIVE",
        sourceSubmissionId: submission.id,
        submittedById: submission.submittedById ?? null,
      },
    });
    await db.sourceSubmission.update({
      where: { id },
      data: {
        status: "APPROVED",
        reviewNote: reviewNote ?? "Approved — listed in the provider directory",
        reviewedAt: new Date(),
        createdProviderId: provider.id,
      },
    });
    invalidateMarketCache();
    return NextResponse.json({ ok: true, status: "APPROVED", providerId: provider.id });
  }

  let slug = slugify(submission.siteName) || `shop-${Date.now().toString(36)}`;
  const slugTaken = await db.shop.findFirst({ where: { countryId: submission.countryId, slug } });
  if (slugTaken) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

  const shop = await db.shop.create({
    data: {
      countryId: submission.countryId,
      key: `${submission.country.slug}-${slug}-${Date.now().toString(36).slice(-4)}`,
      slug,
      name: submission.siteName,
      tagline: submission.siteCategory,
      website: submission.siteUrl,
      color: "#0d9488",
      siteCategory: submission.siteCategory,
      status: activate ? "ACTIVE" : "PENDING",
      adapterKey: slug,
      adapterMode: "simulation",
      adapterConfig: JSON.stringify({ priceLevel: 1, volatilityPct: 1, catalogSize: 12 }),
      syncEnabled: true,
      syncIntervalHours: Number(config["sync.defaultIntervalHours"] ?? 24),
      sourceSubmissionId: submission.id,
    },
  });

  await db.sourceSubmission.update({
    where: { id },
    data: { status: "APPROVED", reviewNote: reviewNote ?? "Approved — adapter created", reviewedAt: new Date(), createdShopId: shop.id },
  });

  let firstRun: Awaited<ReturnType<typeof runShopSync>> | null = null;
  if (runFirstSync) {
    firstRun = await runShopSync(shop.id, "MANUAL");
  }
  invalidateMarketCache();
  return NextResponse.json({ ok: true, status: "APPROVED", shopId: shop.id, shopStatus: shop.status, firstRun });
}
