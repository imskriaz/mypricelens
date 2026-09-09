import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({
      ok: true,
      service: "pricelens-api",
      database: "ok",
      release: process.env.PRICELENS_RELEASE_ID ?? null,
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { ok: false, service: "pricelens-api", database: "unavailable" },
      { status: 503 },
    );
  }
}
