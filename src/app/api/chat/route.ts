import { NextRequest, NextResponse } from "next/server";
import ZAI from "z-ai-web-dev-sdk";
import { getCountry, searchProducts, getHomeData, getProductDetail } from "@/lib/market";
import { getSiteConfig } from "@/lib/config";
import { getAiRuntimeStatus, withAiDeadline } from "@/lib/ai-runtime";

// POST /api/chat — market assistant with current, provenance-filtered catalog context.
// The user's latest message is matched against the country's catalog; the best
// prices + a market snapshot are injected as context before the LLM call.
// Escalations (account problems, data disputes, partnerships) point to /support.

type ChatMsg = { role: "user" | "assistant"; content: string };

// very light in-memory rate limit (per process)
const hits = new Map<string, number[]>();
function allow(key: string, max = 30, windowMs = 10 * 60_000): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(key, list);
  return list.length <= max;
}

const STOPWORDS = new Set([
  "the", "a", "an", "is", "are", "was", "what", "which", "where", "how", "much", "price", "prices",
  "of", "for", "in", "on", "at", "to", "and", "or", "today", "now", "best", "cheapest", "cheap",
  "cost", "costs", "does", "do", "i", "my", "me", "you", "your", "can", "should", "about", "tell",
  "give", "show", "find", "compare", "vs", "from", "with", "that", "this", "it", "its", "kg", "kg?",
]);

function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
}

function catalogReply({
  question,
  countrySlug,
  currencySymbol,
  matches,
  pageProduct,
}: {
  question: string;
  countrySlug: string;
  currencySymbol: string;
  matches: { name: string; slug: string; bestPrice: number | null; bestShop: string | null; unit: string }[];
  pageProduct: { name: string; slug: string; bestPrice: number | null; bestShop: string | null; unit: string } | null;
}): string {
  const normalized = question.toLowerCase();
  if (/community|report|consensus/.test(normalized)) {
    return "Shop prices and community reports are shown separately. Shop prices come from the seller, while community prices reflect recent reports from people using MyPriceLens.";
  }
  if (/support|ticket|problem|bug|dispute|account/.test(normalized)) {
    return "For an account issue, data dispute, or bug, open Support & tickets at /support. Your ticket and replies are stored in MyPriceLens so the support team can follow the full thread.";
  }
  if (/cart|basket/.test(normalized)) {
    return `Open /${countrySlug}/cart to refresh your basket against the current recorded catalog prices. The basket stays on this device, while totals and shop suggestions are recalculated from MyPriceLens data.`;
  }

  const candidates = pageProduct ? [pageProduct, ...matches.filter((item) => item.slug !== pageProduct.slug)] : matches;
  const priced = candidates.filter((item) => item.bestPrice != null).slice(0, 3);
  if (priced.length) {
    const lines = priced.map((item) =>
      `${item.name}: ${currencySymbol}${item.bestPrice} at ${item.bestShop ?? "a recorded provider"} (/${countrySlug}/marketplace/products/${item.slug})`,
    );
    return `Here are the best currently recorded provider prices I can verify:\n${lines.map((line) => `- ${line}`).join("\n")}\nCheck the product page for its timestamp, availability, and separate community reports.`;
  }
  if (pageProduct) {
    return `I found ${pageProduct.name}, but there is no verified provider price available for it right now. Its product page still shows any separate community reports and price history.`;
  }
  return `I could not match that question to a priced product. Browse /${countrySlug}/marketplace/products or name a product more specifically; I will only quote prices present in the MyPriceLens catalog.`;
}

export async function POST(req: NextRequest) {
  try {
    const config = await getSiteConfig();
    if (config["chat.enabled"] === false) {
      return NextResponse.json({ error: "The AI assistant is currently disabled" }, { status: 403 });
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
    if (!allow(ip)) return NextResponse.json({ error: "A little too much chatting — try again in a few minutes" }, { status: 429 });

    const body = await req.json();
    const countrySlug = String(body.country ?? "bd");
    // page context — the assistant knows what the user is looking at
    const page: { path?: string; title?: string; productSlug?: string } =
      body.page && typeof body.page === "object" ? body.page : {};
    const messages: ChatMsg[] = Array.isArray(body.messages)
      ? body.messages.slice(-12).map((m: ChatMsg) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content).slice(0, 2000) }))
      : [];
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return NextResponse.json({ error: "Say something first" }, { status: 400 });

    const country = await getCountry(countrySlug);
    if (!country) return NextResponse.json({ error: "Invalid country" }, { status: 400 });

    // ---- page-aware context: the product the user is currently viewing -----
    let pageCtx = "";
    let contextLabel: string | null = null;
    let pageProduct: { name: string; slug: string; bestPrice: number | null; bestShop: string | null; unit: string } | null = null;
    if (page.productSlug) {
      const detail = await getProductDetail(country, String(page.productSlug), 30).catch(() => null);
      if (detail) {
        // Provider rows include unavailable offers for transparency. Attribute
        // the published best price only to an actually available provider.
        const best = detail.providers.find((provider) => provider.inStock);
        pageProduct = {
          name: detail.product.name,
          slug: detail.product.slug,
          bestPrice: detail.bestPrice,
          bestShop: best?.shop.name ?? null,
          unit: detail.product.unit,
        };
        contextLabel = `Reading: ${detail.product.name}`;
        pageCtx = [
          "THE USER IS CURRENTLY VIEWING THIS PRODUCT PAGE (answer about THIS product by default):",
          `- ${detail.product.name}${detail.product.brand ? ` (${detail.product.brand})` : ""} ${detail.product.unit} — /${country.slug}/marketplace/products/${detail.product.slug}`,
          detail.bestPrice != null
            ? `- Best recorded in-stock provider price: ${detail.bestPrice} ${country.currencySymbol} at ${best?.shop.name ?? "—"} · ${detail.providerCount} provider listings`
            : "- No provider listing yet — community reports are the current signal",
          detail.consensus
            ? `- Community consensus: ${detail.consensus.price} ${country.currencySymbol} (${detail.consensus.count} reports, separate from provider prices)`
            : "- No community reports in the window",
          detail.low30 != null ? `- 30-day range: ${detail.low30}–${detail.high30} ${country.currencySymbol} · day change ${detail.dayPct?.toFixed(1) ?? "n/a"}% · week ${detail.weekPct?.toFixed(1) ?? "n/a"}%` : "",
          detail.product.subName ? `- Category: ${detail.product.categoryName} › ${detail.product.subName}` : `- Category: ${detail.product.categoryName}`,
          detail.watchers ? `- ${detail.watchers} users watch this product` : "",
        ]
          .filter(Boolean)
          .join("\n");
      }
    } else if (page.path) {
      const path = String(page.path).slice(0, 120);
      if (path.includes("/community")) {
        contextLabel = "Reading: Community";
        pageCtx = "THE USER IS ON the Community section (providers, shops, and people who contribute prices — anyone can submit or claim a provider listing).";
      } else if (path.includes("/trends")) {
        contextLabel = "Reading: Trends";
        pageCtx = "THE USER IS ON the Trends page (market index, category trends, price changes between any two dates).";
      } else if (path.includes("/marketplace/products")) {
        contextLabel = "Reading: Products";
        pageCtx = "THE USER IS ON the Marketplace products section (category browsing, filters, provider prices, and separate community reports).";
      } else if (path.includes("/marketplace/services")) {
        contextLabel = "Reading: Services";
        pageCtx = "THE USER IS ON the Marketplace services section (provider rates, coverage, and service requests).";
      } else if (path.includes("/marketplace/offers")) {
        contextLabel = "Reading: Offers";
        pageCtx = "THE USER IS ON the Marketplace offers section (producers list supply, buyers bid, and accepted bids become orders).";
      } else if (path.includes("/cart")) {
        contextLabel = "Reading: Cart";
        pageCtx = "THE USER IS ON the Cart page (country-level, no account needed; shows the cheapest way to buy the basket).";
      } else if (path.includes("/activity")) {
        contextLabel = "Reading: Activity";
        pageCtx = "THE USER IS ON the public activity feed showing recent changes across prices, products, providers, services, offers, and community contributions.";
      }
      if (page.title) {
        pageCtx += `\nPage title: "${String(page.title).slice(0, 80)}"`;
      }
    }

    // ---- build provenance-filtered catalog context --------------------------
    const words = keywords(lastUser.content);
    const searches: string[] = [words.slice(0, 3).join(" "), words[0] ?? ""].filter((s) => s.length > 1);
    type Hit = Awaited<ReturnType<typeof searchProducts>>[number];
    const found = new Map<string, Hit>();
    for (const q of [...new Set(searches)]) {
      try {
        const items = await searchProducts(country, q, 6);
        for (const it of items) if (found.size < 6 && !found.has(it.slug)) found.set(it.slug, it);
      } catch { /* ignore search failures */ }
      if (found.size >= 4) break;
    }

    const home = await getHomeData(country).catch(() => null);
    const priceCtx = found.size
      ? [
          "Recorded provider prices (best price first; provenance and age are shown on product pages):",
          ...[...found.values()].map(
            (p) =>
              `- ${p.emoji} ${p.name} (${p.unit}, ${p.categoryName}): best ${p.bestPrice != null ? p.bestPrice : "n/a"} ${country.currencySymbol} at ${p.bestShop ?? "—"} — page /${country.slug}/marketplace/products/${p.slug}`
          ),
        ].join("\n")
      : "No catalog product matched the question.";

    const marketCtx = home
      ? [
          `Country: ${country.name} (${country.flag}), currency ${country.currency} (${country.currencySymbol}).`,
          `Products: ${home.stats.products}; shops: ${home.stats.shops}; recent community reports: ${home.stats.reports30}.`,
          home.marketIndex.length > 1
            ? `Market index (day1=100): latest ${(home.marketIndex[home.marketIndex.length - 1].v).toFixed(1)} vs ${(home.marketIndex[0].v).toFixed(1)} at the start of the window.`
            : "",
        ]
        .filter(Boolean)
        .join(" ")
      : "Market snapshot unavailable.";

    const system = [
      "You are the MyPriceLens assistant — a friendly market-intelligence and marketplace helper embedded in the website.",
      "You help users: find where a product is cheapest, understand price history/trends, explain the data policy,",
      "and point them to the right page (Products, Trends, Exchange, Providers, Cart, Support).",
      "",
      "PRICE INFORMATION (mention when relevant): shop prices and community reports are shown separately with their dates and sources;",
      "community prices are reports shared by users and labelled 'Community'. Do not describe them as shop prices.",
      "Community consensus = most frequently reported value. The Price Trail on each product page shows exactly how its price evolved.",
      "",
      "CONTEXT:",
      marketCtx,
      pageCtx ? "\n" + pageCtx : "",
      "",
      "MATCHED PRODUCTS for this question:",
      priceCtx,
      "",
      "RULES:",
      "- Keep answers short (2-5 sentences) and conversational. Use plain text or short markdown lists, no headings.",
      `- Money format: ${country.currencySymbol} with the number (e.g. ${country.currencySymbol}120).`,
      "- Only use the product prices from the context above. If nothing matched, say what the site can do and suggest the Products page.",
      "- If the user asks about the page they're viewing, use the PAGE context first.",
      "- For account or sign-in questions, direct the user to the sign-in form and describe only the options shown there.",
      "- For bugs, disputes, partnerships or anything you can't solve: recommend the Support & tickets page (/support).",
      "- Never invent prices or shops. If unsure, say so.",
    ].join("\n");

    const matched = [...found.values()].map((p) => ({
      slug: p.slug,
      name: p.name,
      emoji: p.emoji,
      bestPrice: p.bestPrice,
      bestShop: p.bestShop,
      unit: p.unit,
    }));
    const fallback = catalogReply({
      question: lastUser.content,
      countrySlug: country.slug,
      currencySymbol: country.currencySymbol,
      matches: matched,
      pageProduct,
    });

    const runtime = await getAiRuntimeStatus();
    let reply = fallback;
    let mode: "external-ai" | "catalog" | "catalog-fallback" = "catalog";
    if (runtime.configured) {
      try {
        const zai = await ZAI.create();
        const completion = await withAiDeadline(zai.chat.completions.create({
          ...(runtime.model ? { model: runtime.model } : {}),
          messages: [
            { role: "system", content: system },
            ...messages.map((m) => ({ role: m.role, content: m.content })),
          ],
          thinking: { type: "disabled" },
        }), 12_000);
        const externalReply = completion.choices[0]?.message?.content?.trim();
        if (externalReply) {
          reply = externalReply;
          mode = "external-ai";
        } else {
          mode = "catalog-fallback";
        }
      } catch {
        mode = "catalog-fallback";
      }
    }

    return NextResponse.json({
      reply,
      mode,
      contextLabel,
      matched,
    });
  } catch (err) {
    console.error("chat error", err);
    return NextResponse.json({ error: "The assistant is unavailable right now" }, { status: 500 });
  }
}
