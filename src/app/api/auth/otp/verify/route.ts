import { NextResponse } from "next/server";
import { verifyLoginCode } from "@/lib/auth";

// POST /api/auth/otp/verify — confirm the 6-digit code and sign in.
// New emails get an account created on first verify (passwordless).
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const result = await verifyLoginCode(body.email, body.code);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ user: result.user, created: result.created });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
