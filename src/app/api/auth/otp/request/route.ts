import { NextResponse } from "next/server";
import { issueLoginCode } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";

// POST /api/auth/otp/request — passwordless "email me a sign-in code".
// Body: { email, name?, phone? } — name is required only for NEW accounts.
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const config = await getSiteConfig();
    const devDisplay = config["auth.otpDevDisplay"] !== "false";
    const result = await issueLoginCode({
      email: body.email,
      name: body.name,
      phone: body.phone,
      purpose: "LOGIN",
      devDisplay,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({
      sent: true,
      email: result.email,
      isNewUser: result.isNewUser,
      expiresInMin: result.expiresInMin,
      // demo mode only (no SMTP in this environment): the code shows on screen
      devCode: result.devCode,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
