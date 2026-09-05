import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  activityTargetExists, addActivityComment, getActivitySocialSummary, listActivityComments,
  parseActivityReaction, parseActivityTargetType, toggleActivityReaction,
} from "@/lib/activity-social";
import { getCountry } from "@/lib/market";

async function context(values: { country: unknown; targetType: unknown; targetId: unknown }) {
  const country = await getCountry(String(values.country ?? ""));
  const targetType = parseActivityTargetType(values.targetType);
  const targetId = String(values.targetId ?? "");
  if (!country || !targetType || !targetId || !await activityTargetExists(country.id, targetType, targetId)) return null;
  return { country, targetType, targetId };
}

export async function GET(request: NextRequest) {
  const resolved = await context({
    country: request.nextUrl.searchParams.get("country"),
    targetType: request.nextUrl.searchParams.get("targetType"),
    targetId: request.nextUrl.searchParams.get("targetId"),
  });
  if (!resolved) return NextResponse.json({ error: "Activity item not found" }, { status: 404 });
  const user = await getCurrentUser();
  const [summary, comments] = await Promise.all([
    getActivitySocialSummary(resolved.targetType, resolved.targetId, user?.id),
    listActivityComments(resolved.targetType, resolved.targetId, resolved.country.slug, 30, user?.id),
  ]);
  return NextResponse.json({ summary, comments });
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Sign in to join the conversation", needAuth: true }, { status: 401 });
    const body = await request.json();
    const resolved = await context(body);
    if (!resolved) return NextResponse.json({ error: "Activity item not found" }, { status: 404 });
    if (body.action === "comment") {
      const result = await addActivityComment({ userId: user.id, countryId: resolved.country.id, countrySlug: resolved.country.slug, targetType: resolved.targetType, targetId: resolved.targetId, body: body.body, actorType: body.actorType, actorId: body.actorId });
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ comment: result.comment, summary: await getActivitySocialSummary(resolved.targetType, resolved.targetId, user.id) }, { status: 201 });
    }
    if (body.action === "reaction") {
      const kind = parseActivityReaction(body.kind);
      if (!kind) return NextResponse.json({ error: "Invalid reaction" }, { status: 400 });
      const result = await toggleActivityReaction({ userId: user.id, countryId: resolved.country.id, targetType: resolved.targetType, targetId: resolved.targetId, kind, actorType: body.actorType, actorId: body.actorId });
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
      return NextResponse.json({ summary: result.summary });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON request" }, { status: 400 });
    console.error("Activity social request failed", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Could not update this activity item" }, { status: 500 });
  }
}
