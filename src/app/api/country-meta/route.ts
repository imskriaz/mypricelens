import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCountry } from "@/lib/market";

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("country") ?? "bd";
  const country = await getCountry(slug);
  if (!country) return NextResponse.json({ categories: [] }, { status: 404 });
  const categories = await db.category.findMany({
    where: { countryId: country.id },
    orderBy: { sortOrder: "asc" },
    select: { slug: true, name: true, emoji: true },
  });
  return NextResponse.json({ country: { slug: country.slug, name: country.name }, categories });
}
