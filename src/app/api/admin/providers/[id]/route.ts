import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { sendEmail } from "@/lib/email";

// POST /api/admin/providers/[id] — manage a provider directory entry:
//   verify      → mark the listing Verified (details checked by staff)
//   approveClaim → approve the pending owner claim
//   rejectClaim  → reject the pending claim
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }
  try {
    const { id } = await params;
    const body = await req.json();
    const action = String(body.action ?? "");

    const provider = await db.provider.findUnique({ where: { id }, include: { claimedBy: true, country: true } });
    if (!provider) return NextResponse.json({ error: "Provider not found" }, { status: 404 });

    if (action === "verify") {
      await db.provider.update({ where: { id }, data: { verifiedAt: new Date() } });
      return NextResponse.json({ ok: true, verified: true });
    }

    if (action === "approveClaim") {
      if (!provider.claimedById || provider.claimStatus !== "PENDING") {
        return NextResponse.json({ error: "No pending claim on this listing" }, { status: 400 });
      }
      await db.provider.update({
        where: { id },
        data: { claimStatus: "APPROVED", verifiedAt: provider.verifiedAt ?? new Date() },
      });
      if (provider.claimedBy) {
        await sendEmail({
          to: provider.claimedBy.email,
          subject: `Claim approved — ${provider.name}`,
          body: `Hi ${provider.claimedBy.name},\n\nYour claim for "${provider.name}" is approved — the directory now shows it as claimed by you.\n\n— PriceLens`,
          kind: "CLAIM",
          relatedId: provider.id,
        });
      }
      return NextResponse.json({ ok: true, claimStatus: "APPROVED" });
    }

    if (action === "rejectClaim") {
      await db.provider.update({
        where: { id },
        data: { claimStatus: "REJECTED", claimedById: null, claimedAt: null },
      });
      return NextResponse.json({ ok: true, claimStatus: "REJECTED" });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Could not update the provider" }, { status: 500 });
  }
}
