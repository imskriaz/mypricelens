import { NextResponse } from "next/server";
import { issueLoginCode } from "@/lib/auth";
import { getSiteConfig, isOtpDevDisplayEnabled } from "@/lib/config";
import { findPhoneUser, normalizePhone } from "@/lib/phone";

// POST /api/auth/otp/request — passwordless "email me a sign-in code".
// Body: { email, name?, phone? } — phone is required only for new accounts;
// name is optional and falls back to a readable value derived from the email.
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const config = await getSiteConfig();
    if (!body.email && body.phone) {
      const phone = normalizePhone(body.phone);
      if (!phone) return NextResponse.json({ error: "Enter an international phone number including + and country code" }, { status: 400 });
      const owner = await findPhoneUser(phone);
      if (!owner || !owner.active) return NextResponse.json({ error: "Phone sign-in is unavailable for these details. You can create an account with email." }, { status: 401 });
      const result = await issueLoginCode({ email: owner.email, phone, channel: "SMS", devDisplay: isOtpDevDisplayEnabled(config, process.env.NODE_ENV, owner.email) });
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ phone, channel: "sms", sent: result.deliveryStatus === "SENT", deliveryStatus: result.deliveryStatus, expiresInMin: result.expiresInMin, devCode: result.devCode, isNewUser: false });
    }
    const devDisplay = isOtpDevDisplayEnabled(config, process.env.NODE_ENV, body.email);
    const result = await issueLoginCode({
      email: body.email,
      name: body.name,
      phone: body.phone,
      password: body.password,
      passwordConfirmation: body.passwordConfirmation,
      purpose: "LOGIN",
      devDisplay,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({
      sent: result.deliveryStatus === "SENT",
      deliveryStatus: result.deliveryStatus,
      email: result.email,
      channel: "email",
      isNewUser: result.isNewUser,
      expiresInMin: result.expiresInMin,
      // Explicit local-development mode only; production never receives this field value.
      devCode: result.devCode,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
