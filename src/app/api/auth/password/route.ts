import { NextResponse } from "next/server";
import { signInWithPassword } from "@/lib/auth";
export async function POST(req: Request) {
  try {
    const { email, password } = await req.json();
    if (typeof email !== "string" || typeof password !== "string" || password.length < 6) return NextResponse.json({ error: "Enter an email and a password of at least 6 characters" }, { status: 400 });
    const result = await signInWithPassword(email, password);
    return result.ok ? NextResponse.json({ user: result.user }) : NextResponse.json({ error: result.error }, { status: 401 });
  } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
}
