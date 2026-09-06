import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

// GET — moderation queues: feedback + content reports (for /admin/feedback)
export async function GET(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const feedback = await db.feedback.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { user: { select: { name: true, email: true } } },
  });

  const reports = await db.contentReport.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { reporter: { select: { name: true } } },
  });

  // resolve human-readable targets for content reports
  const productIds = reports.filter((r) => r.targetType === "PRODUCT").map((r) => r.targetId);
  const reportIds = reports.filter((r) => r.targetType === "PRICE_REPORT").map((r) => r.targetId);
  const commentIds = reports.filter((r) => r.targetType === "COMMENT").map((r) => r.targetId);
  const shopIds = reports.filter((r) => r.targetType === "SHOP").map((r) => r.targetId);

  type ProductLite = { id: string; name: string; slug: string };
  type ReportLite = { id: string; price: number; storeName: string | null; product: { name: string; slug: string } };
  type CommentLite = { id: string; body: string; product: { name: string; slug: string } };
  type ShopLite = { id: string; name: string };

  const [products, priceReports, comments, shops] = await Promise.all([
    productIds.length ? db.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, slug: true } }) : Promise.resolve([] as ProductLite[]),
    reportIds.length ? db.userReport.findMany({ where: { id: { in: reportIds } }, select: { id: true, price: true, storeName: true, product: { select: { name: true, slug: true } } } }) : Promise.resolve([] as ReportLite[]),
    commentIds.length ? db.comment.findMany({ where: { id: { in: commentIds } }, select: { id: true, body: true, product: { select: { name: true, slug: true } } } }) : Promise.resolve([] as CommentLite[]),
    shopIds.length ? db.shop.findMany({ where: { id: { in: shopIds } }, select: { id: true, name: true } }) : Promise.resolve([] as ShopLite[]),
  ]);

  const productById = new Map<string, ProductLite>(products.map((p) => [p.id, p]));
  const reportById = new Map<string, ReportLite>(priceReports.map((r) => [r.id, r]));
  const commentById = new Map<string, CommentLite>(comments.map((c) => [c.id, c]));
  const shopById = new Map<string, ShopLite>(shops.map((s) => [s.id, s]));

  return NextResponse.json({
    feedback: feedback.map((f) => ({
      id: f.id,
      userName: f.user?.name ?? null,
      email: f.user?.email ?? f.email,
      kind: f.kind,
      message: f.message,
      page: f.page,
      status: f.status,
      createdAt: f.createdAt.toISOString(),
    })),
    reports: reports.map((r) => {
      let targetLabel = r.targetId;
      let targetSlug: string | null = null;
      if (r.targetType === "PRODUCT") {
        const p = productById.get(r.targetId);
        targetLabel = p ? `Product — ${p.name}` : "(deleted product)";
        targetSlug = p?.slug ?? null;
      } else if (r.targetType === "PRICE_REPORT") {
        const pr = reportById.get(r.targetId);
        targetLabel = pr ? `Price report — ${pr.price} at ${pr.storeName ?? "a store"} on ${pr.product.name}` : "(deleted price report)";
        targetSlug = pr?.product.slug ?? null;
      } else if (r.targetType === "COMMENT") {
        const cm = commentById.get(r.targetId);
        targetLabel = cm ? `Comment on ${cm.product.name} — “${cm.body.slice(0, 60)}${cm.body.length > 60 ? "…" : ""}”` : "(deleted comment)";
        targetSlug = cm?.product.slug ?? null;
      } else {
        const s = shopById.get(r.targetId);
        targetLabel = s ? `Shop — ${s.name}` : "(deleted shop)";
      }
      return {
        id: r.id,
        reporterName: r.reporter?.name ?? null,
        targetType: r.targetType,
        targetLabel,
        targetSlug,
        reason: r.reason,
        note: r.note,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      };
    }),
  });
}

// PATCH — triage: { kind: "feedback" | "report", id, status }
export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const kind = String(body.kind ?? "");
  const id = String(body.id ?? "");
  const status = String(body.status ?? "");

  if (kind === "feedback") {
    if (!["NEW", "REVIEWED", "DONE"].includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    const data: Record<string, unknown> = { status };
    for (const key of ["kind", "message", "email", "page"] as const) if (body[key] !== undefined) data[key] = body[key] === "" ? null : String(body[key]);
    await db.feedback.update({ where: { id }, data });
    return NextResponse.json({ ok: true });
  }
  if (kind === "report") {
    if (!["OPEN", "RESOLVED", "DISMISSED"].includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    const data: Record<string, unknown> = { status };
    for (const key of ["targetType", "targetId", "reason", "note"] as const) if (body[key] !== undefined) data[key] = body[key] === "" ? null : String(body[key]);
    await db.contentReport.update({ where: { id }, data });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unknown queue" }, { status: 400 });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const kind = String(body.kind ?? "");
  if (kind === "feedback") {
    const message = String(body.message ?? "").trim();
    if (!message) return NextResponse.json({ error: "Message is required" }, { status: 400 });
    const row = await db.feedback.create({ data: { kind: String(body.kindValue ?? body.feedbackKind ?? "IDEA"), message: message.slice(0, 4000), email: body.email ? String(body.email) : null, page: body.page ? String(body.page) : null, status: String(body.status ?? "NEW") } });
    return NextResponse.json({ ok: true, id: row.id });
  }
  if (kind === "report") {
    const targetType = String(body.targetType ?? "PRODUCT"); const targetId = String(body.targetId ?? ""); const reason = String(body.reason ?? "other");
    if (!targetId) return NextResponse.json({ error: "Target id is required" }, { status: 400 });
    const row = await db.contentReport.create({ data: { targetType, targetId, reason, note: body.note ? String(body.note) : null, status: String(body.status ?? "OPEN") } });
    return NextResponse.json({ ok: true, id: row.id });
  }
  return NextResponse.json({ error: "Unknown queue" }, { status: 400 });
}
