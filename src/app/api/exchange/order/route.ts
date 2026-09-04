import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { updateExchangeOrder } from "@/lib/exchange";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const orders = await db.exchangeOrder.findMany({ where: { OR: [{ producerId: user.id }, { buyerId: user.id }] }, orderBy: { createdAt: "desc" }, take: 50, include: { offer: { select: { title: true, unit: true } }, bid: { select: { price: true, quantity: true } } } });
  return NextResponse.json({ orders });
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const result = await updateExchangeOrder(user.id, String(body.orderId ?? ""), String(body.status ?? ""), String(body.note ?? ""));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json(result);
}
