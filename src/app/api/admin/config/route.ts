import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import {
  CONFIG_DEFS,
  applyAdminConfigUpdates,
  getSiteConfig,
  redactSecretConfig,
} from "@/lib/config";
import { getEmailReadiness } from "@/lib/email";

// POST — batch update website-level configuration from /admin/config
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  try {
    const body = await req.json();
    const updates = body?.updates && typeof body.updates === "object" ? body.updates : {};
    const clearSecrets = Array.isArray(body?.clearSecrets)
      ? body.clearSecrets.filter((key: unknown): key is string => typeof key === "string")
      : [];
    const applied = await applyAdminConfigUpdates(updates, clearSecrets);
    return NextResponse.json({ ok: true, applied, email: await getEmailReadiness() });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const [config, email] = await Promise.all([getSiteConfig(), getEmailReadiness()]);
  return NextResponse.json({ config: redactSecretConfig(config), defs: CONFIG_DEFS, email });
}
