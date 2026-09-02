import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { CONFIG_DEFS, getSiteConfig, setConfigValue } from "@/lib/config";

// POST — batch update website-level configuration from /admin/config
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  try {
    const body = await req.json();
    const updates: Record<string, string | number | boolean> = body.updates ?? {};
    const applied: string[] = [];
    for (const [key, value] of Object.entries(updates)) {
      const def = CONFIG_DEFS.find((d) => d.key === key);
      if (!def) continue;
      if (def.type === "number") {
        const n = Number(value);
        if (!isFinite(n)) continue;
        await setConfigValue(key, n);
      } else if (def.type === "boolean") {
        await setConfigValue(key, Boolean(value));
      } else {
        await setConfigValue(key, String(value).slice(0, 200));
      }
      applied.push(key);
    }
    return NextResponse.json({ ok: true, applied });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  const config = await getSiteConfig();
  return NextResponse.json({ config, defs: CONFIG_DEFS });
}
