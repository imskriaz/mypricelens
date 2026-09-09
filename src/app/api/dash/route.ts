import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getOwnerDashboard, claimShop } from "@/lib/dash";

// GET /api/dash — the signed-in shop owner's competitor analysis
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const shops = await getOwnerDashboard(user.id);
  const claimable = await db.shop.findMany({
    where: { ownerId: null, status: { in: ["ACTIVE", "PENDING"] } },
    include: { country: { select: { slug: true, flag: true } } },
    orderBy: { name: "asc" },
    take: 60,
  });
  return NextResponse.json({
    // Kept for older clients; dashboard rendering is controlled by capabilities and records.
    role: user.role,
    capabilities: user.capabilities,
    shops,
    claimable: claimable.map((s) => ({
      id: s.id, name: s.name, countrySlug: s.country.slug, countryFlag: s.country.flag,
    })),
  });
}

// POST /api/dash — { action: "claimShop", shopId } — self-service shop claim
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  try {
    const body = await req.json();
    if (body.action === "claimShop" && body.shopId) {
      const result = await claimShop(user.id, String(body.shopId));
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ ok: true, pending: result.pending, message: "Claim submitted for review" });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
