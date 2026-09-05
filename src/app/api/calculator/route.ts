import { NextRequest, NextResponse } from "next/server";
import { getCountry } from "@/lib/market";
import { getCurrentUser } from "@/lib/auth";
import { estimateMonthlyBudget, parsePlan } from "@/lib/calculator";

// POST /api/calculator — estimate a monthly budget plan against current published provider prices
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const country = await getCountry(String(body.country ?? "bd"));
  if (!country) return NextResponse.json({ error: "Unknown country" }, { status: 400 });
  const plan = parsePlan(JSON.stringify(body.plan ?? null));
  if (!plan || !plan.items.length) return NextResponse.json({ error: "Add at least one item to the plan" }, { status: 400 });
  const estimate = await estimateMonthlyBudget(country, plan);
  return NextResponse.json(estimate);
}
