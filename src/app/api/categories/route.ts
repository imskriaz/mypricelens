import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { findOrCreateCategory } from "@/lib/community";
import { invalidateMarketCache } from "@/lib/market";

// POST — expand the category list from a public submission form
// ("community-expandable categories"). Body: { countrySlug, name, emoji? }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const countrySlug = String(body.countrySlug ?? "");
    const country = await db.country.findFirst({ where: { slug: countrySlug, active: true } });
    if (!country) return NextResponse.json({ error: "Invalid country" }, { status: 400 });

    const res = await findOrCreateCategory(country.id, { name: body.name, emoji: body.emoji });
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });

    invalidateMarketCache();
    return NextResponse.json({
      ok: true,
      category: res.category,
      message:
        res.category.status === "PENDING"
          ? `Category "${res.category.name}" added — it appears after admin review.`
          : `Category "${res.category.name}" added.`,
    });
  } catch {
    return NextResponse.json({ error: "Could not add category" }, { status: 500 });
  }
}
