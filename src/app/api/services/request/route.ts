import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { requestService } from "@/lib/services";

// POST /api/services/request — buyer → provider service request ("get an offer")
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to send service requests", needAuth: true }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const result = await requestService({
    serviceId: String(body.serviceId ?? ""),
    userId: user.id,
    name: String(body.name ?? user.name),
    email: String(body.email ?? user.email),
    message: String(body.message ?? ""),
    quantity: body.quantity ? String(body.quantity) : undefined,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, id: result.id });
}
