import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, canManageCountry } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";
import { slugify } from "@/lib/matching";
import { invalidateMarketCache } from "@/lib/market";

// POST — approve or reject a public source submission.
// Approving creates a disabled live Shop. An administrator must save a reviewed
// extraction mapping before enabling sync, so intake can never publish inferred
// or simulated provider prices.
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
  if (!await canManageCountry(admin, submission.countryId)) return NextResponse.json({ error: "This submission is outside your country scope" }, { status: 403 });
  if (submission.status !== "PENDING") {
    return NextResponse.json({ error: `Submission already ${submission.status}` }, { status: 409 });
  }

  if (action === "reject") {
    const rejected = await db.sourceSubmission.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "REJECTED", reviewNote: reviewNote ?? "Rejected", reviewedAt: new Date() },
    });
    if (!rejected.count) return NextResponse.json({ error: "Submission is no longer pending" }, { status: 409 });
    return NextResponse.json({ ok: true, status: "REJECTED" });
  }

  if (action !== "approve") {
    return NextResponse.json({ error: "action must be approve or reject" }, { status: 400 });
  }

  const config = await getSiteConfig();
  const autoActivate = Boolean(config["intake.autoApproveShops"]);
  const activate = autoActivate;

  // provider-directory submissions (manufacturer / transport / wholesale / farm)
  // approve into the Provider model — shown on /:country/community/{type}.
  if (submission.providerType !== "SHOP") {
    const emoji =
      submission.providerType === "MANUFACTURER" ? "🏭" :
      submission.providerType === "TRANSPORT" ? "🚚" :
      submission.providerType === "FARM" ? "🌾" : "📦";

    const provider = await db.$transaction(async (tx) => {
      const claimed = await tx.sourceSubmission.updateMany({ where: { id, status: "PENDING" }, data: { status: "REVIEWING" } });
      if (!claimed.count) return null;
      const baseSlug = slugify(submission.siteName) || "provider";
      const slug = `${baseSlug}-${submission.id.slice(-6).toLowerCase()}`;
      const created = await tx.provider.create({
        data: {
          countryId: submission.countryId,
          type: submission.providerType,
          slug,
          name: submission.siteName,
          website: submission.siteUrl || "",
          description: submission.dataNotes,
          location: submission.notes?.replace(/^location:\s*/i, "") ?? null,
          emoji,
          status: "ACTIVE",
          sourceSubmissionId: submission.id,
          submittedById: submission.submittedById ?? null,
          claimedById: submission.submittedById ?? null,
          claimStatus: submission.submittedById ? "APPROVED" : null,
          claimedAt: submission.submittedById ? new Date() : null,
        },
      });
      await tx.sourceSubmission.update({ where: { id }, data: { status: "APPROVED", reviewNote: reviewNote ?? "Approved — listed in the provider directory", reviewedAt: new Date(), createdProviderId: created.id } });
      return created;
    });
    if (!provider) return NextResponse.json({ error: "Submission is no longer pending" }, { status: 409 });
    invalidateMarketCache();
    return NextResponse.json({ ok: true, status: "APPROVED", providerId: provider.id });
  }

  const baseSlug = slugify(submission.siteName) || "shop";
  const slug = `${baseSlug}-${submission.id.slice(-6).toLowerCase()}`;
  const shop = await db.$transaction(async (tx) => {
    const claimed = await tx.sourceSubmission.updateMany({ where: { id, status: "PENDING" }, data: { status: "REVIEWING" } });
    if (!claimed.count) return null;
    const created = await tx.shop.create({
      data: {
        countryId: submission.countryId,
        ownerId: submission.submittedById ?? null,
        key: `${submission.country.slug}-${slug}`,
        slug,
        name: submission.siteName,
        tagline: submission.siteCategory,
        website: submission.siteUrl,
        color: "#0d9488",
        siteCategory: submission.siteCategory,
        status: activate ? "ACTIVE" : "PENDING",
        adapterKey: slug,
        adapterMode: "live",
        adapterConfig: null,
        syncEnabled: false,
        syncIntervalHours: Number(config["sync.defaultIntervalHours"] ?? 24),
        sourceSubmissionId: submission.id,
      },
    });
    await tx.sourceSubmission.update({ where: { id }, data: { status: "APPROVED", reviewNote: reviewNote ?? "Approved — live mapping required before sync", reviewedAt: new Date(), createdShopId: created.id } });
    return created;
  });
  if (!shop) return NextResponse.json({ error: "Submission is no longer pending" }, { status: 409 });

  invalidateMarketCache();
  return NextResponse.json({
    ok: true,
    status: "APPROVED",
    shopId: shop.id,
    shopStatus: shop.status,
    firstRun: null,
    firstRunSkipped: runFirstSync
      ? "Save and review a live page mapping before the first sync."
      : null,
    syncReady: false,
  });
}

// PATCH — edit intake metadata from the admin modal. Approval remains an explicit POST action.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const { id } = await params;
  const submission = await db.sourceSubmission.findUnique({ where: { id } });
  if (!submission) return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  if (!await canManageCountry(admin, submission.countryId)) return NextResponse.json({ error: "Outside country scope" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const data: Record<string, string | null> = {};
  for (const field of ["submitterName", "submitterEmail", "submitterPhone", "siteName", "siteUrl", "siteCategory", "providerType", "dataNotes", "categoriesCsv", "notes", "reviewNote"] as const) {
    if (body[field] !== undefined) data[field] = body[field] == null ? null : String(body[field]).slice(0, 2000);
  }
  if (body.status !== undefined && ["PENDING", "APPROVED", "REJECTED"].includes(String(body.status))) data.status = String(body.status);
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  await db.sourceSubmission.update({ where: { id }, data });
  return NextResponse.json({ ok: true });
}
