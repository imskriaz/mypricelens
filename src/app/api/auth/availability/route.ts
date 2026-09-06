import { NextResponse } from "next/server";
import { getEmailReadiness } from "@/lib/email";

export async function GET() {
  const email = await getEmailReadiness();
  return NextResponse.json({ otpReady: email.configured }, { headers: { "cache-control": "no-store" } });
}
