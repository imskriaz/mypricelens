import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createApiKey, listApiKeys, revokeApiKey, scopesForRoles, type ApiScope } from "@/lib/partner";

// GET /api/partner/keys — list my API keys (prefix only, never the full key)
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ signedIn: false, keys: [] });
  const keys = await listApiKeys(user.id);
  return NextResponse.json({
    signedIn: true,
    keys,
    allowedScopes: scopesForRoles(user.roles),
    roles: user.roles,
  });
}

// POST /api/partner/keys — create a key (returned ONCE)
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const allowed = scopesForRoles(user.roles);
  const requested: ApiScope[] = Array.isArray(body.scopes)
    ? (body.scopes.filter((s: string) => allowed.includes(s as ApiScope)) as ApiScope[])
    : allowed;
  const result = await createApiKey(user.id, String(body.label ?? ""), requested);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, key: result.key, id: result.id });
}

// DELETE /api/partner/keys?id=… — revoke
export async function DELETE(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const result = await revokeApiKey(user.id, id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
