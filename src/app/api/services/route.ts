import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createService, removeService, setServiceRequestStatus, listServiceRequestsForOwner, listServiceRequestsForRequester, replyToServiceRequest } from "@/lib/services";
import { db } from "@/lib/db";

// GET /api/services — my service requests inbox (owners)
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ signedIn: false, requests: [] });
  const requests = req.nextUrl.searchParams.get("scope") === "requester"
    ? await listServiceRequestsForRequester(user.id)
    : await listServiceRequestsForOwner(user.id);
  return NextResponse.json({ signedIn: true, requests });
}

// POST /api/services — list a service on a shop / claimed provider you own
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const kind = body.ownerKind === "PROVIDER" ? "PROVIDER" : "SHOP";
  const result = await createService({
    ownerKind: kind,
    ownerId: String(body.ownerId ?? ""),
    ownerIdUser: user.id,
    title: String(body.title ?? ""),
    description: String(body.description ?? ""),
    emoji: body.emoji ? String(body.emoji) : undefined,
    unit: body.unit ? String(body.unit) : undefined,
    rate: body.rate != null ? Number(body.rate) : undefined,
    rateNote: body.rateNote ? String(body.rateNote) : undefined,
    area: body.area ? String(body.area) : undefined,
    minOrder: body.minOrder ? String(body.minOrder) : undefined,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, id: result.id });
}

// PATCH /api/services — remove a service OR update a request status
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body.action === "remove-service") {
    const result = await removeService(user.id, String(body.serviceId ?? ""));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "request-status") {
    const result = await setServiceRequestStatus(user.id, String(body.requestId ?? ""), String(body.status ?? ""));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, status: result.status });
  }
  if (body.action === "request-reply") {
    const result = await replyToServiceRequest(user.id, String(body.requestId ?? ""), String(body.body ?? ""));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true, id: result.id });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

// helper used by the dash UI: list services owned by the caller
export async function PUT() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ services: [] });
  const rows = await db.providerService.findMany({
    where: { OR: [{ ownerId: user.id }, { shop: { ownerId: user.id } }, { provider: { claimedById: user.id } }] },
    orderBy: { createdAt: "desc" },
    include: { provider: { select: { name: true } }, shop: { select: { name: true } } },
  });
  return NextResponse.json({
    services: rows.map((r) => ({
      id: r.id, title: r.title, emoji: r.emoji, unit: r.unit, rate: r.rate,
      rateNote: r.rateNote, area: r.area, status: r.status,
      ownerName: r.provider?.name ?? r.shop?.name ?? null,
    })),
  });
}
