import { NextResponse } from "next/server";
import { registerWithPassword, signInWithPassword } from "@/lib/auth";
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { email, phone, password } = body;
    const identifier = email || phone;
    if (typeof password !== "string" || (!body.register && typeof identifier !== "string")) return NextResponse.json({ error: "Enter your sign-in details" }, { status: 400 });
    const result = body.register
      ? await registerWithPassword({
          email: typeof email === "string" ? email : "",
          phone: typeof phone === "string" ? phone : "",
          name: typeof body.name === "string" ? body.name : "",
          password,
        })
      : await signInWithPassword(identifier, password);
    return result.ok ? NextResponse.json({ user: result.user, created: "created" in result ? result.created : false }) : NextResponse.json({ error: result.error }, { status: result.status });
  } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
}
