import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parsePlan } from "@/lib/calculator";

// POST /api/calculator/plan — save the plan on the user profile (upsert)
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to save your plan" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const plan = parsePlan(JSON.stringify(body.plan ?? null));
  if (!plan) return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
  if (plan.items.length > 60) return NextResponse.json({ error: "Plan is too large" }, { status: 400 });
  await db.user.update({ where: { id: user.id }, data: { budgetPlan: JSON.stringify(plan) } });
  return NextResponse.json({ ok: true });
}

// DELETE /api/calculator/plan — clear the saved plan
export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  await db.user.update({ where: { id: user.id }, data: { budgetPlan: null } });
  return NextResponse.json({ ok: true });
}
