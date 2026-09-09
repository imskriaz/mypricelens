import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, canManageCountry } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const requestedSiteCategory = String(body.siteCategory ?? "market");
  const countryId = String(body.countryId ?? "");
  if (!countryId || !await canManageCountry(admin, countryId)) return NextResponse.json({ error: "Choose a country in your scope" }, { status: 400 });
  const required = ["submitterName", "submitterEmail", "submitterPhone", "siteName", "siteUrl"];
  if (required.some((field) => !String(body[field] ?? "").trim())) return NextResponse.json({ error: "Submitter and site details are required" }, { status: 400 });
  const created = await db.sourceSubmission.create({ data: {
    countryId, submitterName: String(body.submitterName).slice(0, 120), submitterEmail: String(body.submitterEmail).slice(0, 200), submitterPhone: String(body.submitterPhone).slice(0, 60),
    siteName: String(body.siteName).slice(0, 160), siteUrl: String(body.siteUrl).slice(0, 500), siteCategory: (["grocery", "groceries"].includes(requestedSiteCategory) ? "market" : requestedSiteCategory).slice(0, 80), providerType: String(body.providerType ?? "SHOP").slice(0, 40),
    dataNotes: body.dataNotes ? String(body.dataNotes).slice(0, 2000) : null, categoriesCsv: body.categoriesCsv ? String(body.categoriesCsv).slice(0, 1000) : null, notes: body.notes ? String(body.notes).slice(0, 2000) : null, reviewNote: body.reviewNote ? String(body.reviewNote).slice(0, 2000) : null,
  } });
  return NextResponse.json({ ok: true, id: created.id }, { status: 201 });
}
