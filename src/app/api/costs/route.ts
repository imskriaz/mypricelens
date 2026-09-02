import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { addCostEntry, getCostSummary, listCostEntries } from "@/lib/calculator";
import { db } from "@/lib/db";

// GET /api/costs — personal cost tracker (summary + entries)
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ signedIn: false, entries: [], months: [] });
  const [summary, entries] = await Promise.all([getCostSummary(user.id), listCostEntries(user.id)]);
  return NextResponse.json({ signedIn: true, ...summary, entriesRaw: entries.length });
}

// POST /api/costs — log a purchase
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to track costs" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const result = await addCostEntry(user.id, {
    date: String(body.date ?? new Date().toISOString().slice(0, 10)),
    label: String(body.label ?? ""),
    amount: Number(body.amount ?? 0),
    category: body.category ? String(body.category) : undefined,
    note: body.note ? String(body.note) : undefined,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  const summary = await getCostSummary(user.id);
  return NextResponse.json({ ok: true, id: result.id, ...summary });
}

// DELETE /api/costs?id=… — remove an entry
export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const row = await db.costEntry.findFirst({ where: { id, userId: user.id } });
  if (!row) return NextResponse.json({ error: "Entry not found" }, { status: 404 });
  await db.costEntry.delete({ where: { id } });
  const summary = await getCostSummary(user.id);
  return NextResponse.json({ ok: true, ...summary });
}
