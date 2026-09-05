import { NextResponse } from "next/server";
import { verifyLoginCode } from "@/lib/auth";
import { findPhoneUser, normalizePhone } from "@/lib/phone";

// POST /api/auth/otp/verify — confirm the 6-digit code and sign in.
// New emails get an account created on first verify (passwordless).
export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body.email && body.phone) {
      const phone = normalizePhone(body.phone);
      const owner = phone ? await findPhoneUser(phone) : null;
      if (!phone || !owner?.active) return NextResponse.json({ error: "Phone sign-in is unavailable for these details" }, { status: 401 });
      const result = await verifyLoginCode(owner.email, body.code, { channel: "SMS", phone });
      return result.ok ? NextResponse.json({ user: result.user, created: false }) : NextResponse.json({ error: result.error }, { status: result.status });
    }
    const result = await verifyLoginCode(body.email, body.code);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ user: result.user, created: result.created });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
