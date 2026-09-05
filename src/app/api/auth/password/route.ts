import { NextResponse } from "next/server";
import { signInWithPassword } from "@/lib/auth";
export async function POST(req: Request) {
  try {
    const { email, phone, password } = await req.json();
    const identifier = email || phone;
    if (typeof identifier !== "string" || typeof password !== "string") return NextResponse.json({ error: "Enter your sign-in details" }, { status: 400 });
    const result = await signInWithPassword(identifier, password);
    return result.ok ? NextResponse.json({ user: result.user }) : NextResponse.json({ error: result.error }, { status: result.status });
  } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
}
