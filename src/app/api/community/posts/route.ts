import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createCommunityPost } from "@/lib/activity-social";
import { getCountry } from "@/lib/market";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Sign in to post", needAuth: true }, { status: 401 });
    const body = await request.json();
    const country = await getCountry(String(body.country ?? ""));
    if (!country) return NextResponse.json({ error: "Country not found" }, { status: 404 });
    const result = await createCommunityPost(user.id, country.id, country.slug, body.body, body.actorType, body.actorId, {
      kind: body.kind,
      title: body.title,
      imageUrl: body.imageUrl,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json({ post: result.post }, { status: 201 });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON request" }, { status: 400 });
    console.error("Community post request failed", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Could not publish this update" }, { status: 500 });
  }
}
