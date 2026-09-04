import { NextRequest, NextResponse } from "next/server";
import { scrapePage, type ScrapeConfig } from "@/lib/scraper";
import { requireAdmin } from "@/lib/auth";

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin required" }, { status: 403 });
  try {
    const body = await req.json();
    const url = String(body.url ?? "").trim();
    if (!url) return NextResponse.json({ error: "URL is required" }, { status: 400 });
    if (url.length > 2_000) return NextResponse.json({ error: "URL is too long" }, { status: 400 });
    const rawSelectors = body.config?.selectors;
    const selectors = rawSelectors && typeof rawSelectors === "object" && !Array.isArray(rawSelectors)
      ? Object.fromEntries(Object.entries(rawSelectors).filter(([key, value]) =>
        ["name", "price", "unit", "brand", "url", "availability", "image"].includes(key) && typeof value === "string" && value.length <= 240))
      : {};
    const config: ScrapeConfig = {
      selectors,
      itemSelector: typeof body.config?.itemSelector === "string" ? body.config.itemSelector.slice(0, 120) : undefined,
    };
    const result = await scrapePage(url, config);
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not fetch page" }, { status: 400 });
  }
}
