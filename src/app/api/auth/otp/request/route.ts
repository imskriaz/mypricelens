import { NextResponse } from "next/server";
import { issueLoginCode } from "@/lib/auth";
import { getSiteConfig, isOtpDevDisplayEnabled } from "@/lib/config";
import { db } from "@/lib/db";

// POST /api/auth/otp/request — passwordless "email me a sign-in code".
// Body: { email, name?, phone? } — phone is required only for new accounts;
// name is optional and falls back to a readable value derived from the email.
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const config = await getSiteConfig();
    if (!body.email && body.phone) {
      const owner = await db.user.findFirst({ where: { phone: String(body.phone).trim() }, select: { email: true } });
      if (!owner) return NextResponse.json({ error: "No account uses this phone yet. Create an account with email first." }, { status: 404 });
      body.email = owner.email;
    }
    const devDisplay = isOtpDevDisplayEnabled(config, process.env.NODE_ENV, body.email);
    const result = await issueLoginCode({
      email: body.email,
      name: body.name,
      phone: body.phone,
      purpose: "LOGIN",
      devDisplay,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({
      sent: result.deliveryStatus === "SENT",
      deliveryStatus: result.deliveryStatus,
      email: result.email,
      isNewUser: result.isNewUser,
      expiresInMin: result.expiresInMin,
      // Explicit local-development mode only; production never receives this field value.
      devCode: result.devCode,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
