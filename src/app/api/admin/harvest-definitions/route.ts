import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAdminCountryIds, requireAdmin } from "@/lib/auth";

const STRATEGIES = new Set(["HTTP", "JSON", "BROWSER"]);
const MAX_CONFIG_BYTES = 50_000;

function parseConfig(value: unknown): { ok: true; value: Record<string, unknown>; serialized: string } | { ok: false; error: string } {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return { ok: false, error: "Configuration must be valid JSON." };
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Configuration must be a JSON object." };
  }
  const serialized = JSON.stringify(parsed);
  if (Buffer.byteLength(serialized, "utf8") > MAX_CONFIG_BYTES) {
    return { ok: false, error: "Configuration is too large (maximum 50 KB)." };
  }
  return { ok: true, value: parsed as Record<string, unknown>, serialized };
}

function serializeDefinition(definition: {
  id: string;
  key: string;
  adapterKey: string;
  version: string;
  enabled: boolean;
  strategy: string;
  config: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  shops: Array<{ id: string; name: string; adapterKey: string; country: { flag: string } }>;
}) {
  let config: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(definition.config);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) config = parsed as Record<string, unknown>;
  } catch {
    // Keep malformed legacy config visible as an empty editor rather than
    // leaking a server-side parse error into the admin page.
  }
  return {
    id: definition.id,
    key: definition.key,
    adapterKey: definition.adapterKey,
    version: definition.version,
    enabled: definition.enabled,
    strategy: definition.strategy,
    config,
    notes: definition.notes,
    createdAt: definition.createdAt.toISOString(),
    updatedAt: definition.updatedAt.toISOString(),
    shops: definition.shops.map((shop) => ({ id: shop.id, name: shop.name, adapterKey: shop.adapterKey, flag: shop.country.flag })),
  };
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const countryIds = await getAdminCountryIds(admin);
  const shopScope = countryIds ? { countryId: { in: countryIds } } : {};
  const definitions = await db.harvestDefinition.findMany({
    where: countryIds ? { shops: { some: shopScope } } : undefined,
    include: {
      shops: {
        where: shopScope,
        select: { id: true, name: true, adapterKey: true, country: { select: { flag: true } } },
        orderBy: { name: "asc" },
      },
    },
    orderBy: { key: "asc" },
  });
  return NextResponse.json({ definitions: definitions.map(serializeDefinition) });
}

export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin required" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) return NextResponse.json({ error: "Definition id is required." }, { status: 400 });

  const definition = await db.harvestDefinition.findUnique({
    where: { id },
    include: { shops: { select: { countryId: true } } },
  });
  if (!definition) return NextResponse.json({ error: "Harvest definition not found." }, { status: 404 });
  const countryIds = await getAdminCountryIds(admin);
  if (countryIds && definition.shops.some((shop) => !countryIds.includes(shop.countryId))) {
    return NextResponse.json({ error: "This definition is outside your country scope." }, { status: 403 });
  }

  const data: { enabled?: boolean; strategy?: string; version?: string; config?: string; notes?: string | null } = {};
  if (body.enabled != null) data.enabled = Boolean(body.enabled);
  if (body.strategy != null) {
    const strategy = String(body.strategy).trim().toUpperCase();
    if (!STRATEGIES.has(strategy)) return NextResponse.json({ error: "Strategy must be HTTP, JSON, or BROWSER." }, { status: 400 });
    data.strategy = strategy;
  }
  if (body.version != null) {
    const version = String(body.version).trim();
    if (!version || version.length > 120) return NextResponse.json({ error: "Version must be 1–120 characters." }, { status: 400 });
    data.version = version;
  }
  if (body.config != null) {
    const parsed = parseConfig(body.config);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    data.config = parsed.serialized;
  }
  if (body.notes != null) {
    const notes = String(body.notes).trim();
    if (notes.length > 2_000) return NextResponse.json({ error: "Notes must be 2,000 characters or fewer." }, { status: 400 });
    data.notes = notes || null;
  }
  if (!Object.keys(data).length) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });

  const updated = await db.harvestDefinition.update({ where: { id }, data, include: { shops: { select: { id: true, name: true, adapterKey: true, country: { select: { flag: true } } } } } });
  return NextResponse.json({ ok: true, definition: serializeDefinition(updated) });
}
