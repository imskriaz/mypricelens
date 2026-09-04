import { NextResponse } from "next/server";
import { createBearerSession, verifyLoginCode } from "@/lib/auth";

// Mobile clients cannot depend on a browser cookie jar. A successful OTP
// verification therefore issues one revocable DB-backed bearer session. The
// raw token is returned once and only its SHA-256 digest is stored server-side.
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const result = await verifyLoginCode(body.email, body.code, { createSession: false });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const session = await createBearerSession(result.user.id);
    return NextResponse.json(
      { user: result.user, created: result.created, session },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
