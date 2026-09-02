import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { toggleFollow } from "@/lib/social";

// POST /api/follow — follow / unfollow a member by handle
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to follow members", needAuth: true }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const handle = String(body.handle ?? "");
  const result = await toggleFollow(user.id, handle);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, following: result.following });
}
