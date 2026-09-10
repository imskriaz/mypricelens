import { NextRequest, NextResponse } from "next/server";
import { getSiteConfig } from "@/lib/config";
import { getCountry, getProductCards, type ProductQuery } from "@/lib/market";

const MAX_PAGE = 10_000;
const MAX_PAGE_SIZE = 60;
const VALID_SORTS = new Set(["trending", "price-asc", "price-desc", "drop", "rise", "name", "community", "popular"]);

function boundedText(params: URLSearchParams, key: string, maxLength = 160, trim = false) {
  const value = (params.get(key) ?? "").slice(0, maxLength);
  return trim ? value.trim() : value;
}

function optionalNumber(params: URLSearchParams, key: string) {
  const raw = params.get(key);
  if (!raw) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const country = await getCountry(boundedText(params, "country", 100, true) || "bd");
  if (!country) return NextResponse.json({ error: "Country not found" }, { status: 404 });

  const config = await getSiteConfig();
  const configuredPageSize = Number(config["display.rowsPerPage"] ?? 24);
  const perPage = Math.min(MAX_PAGE_SIZE, Math.max(1, Number.isFinite(configuredPageSize) ? configuredPageSize : 24));
  const requestedPage = Number(params.get("page") ?? "1");
  const page = Math.min(MAX_PAGE, Math.max(1, Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1));
  const requestedSort = boundedText(params, "sort", 32) || "trending";
  const query: ProductQuery = {
    q: boundedText(params, "q", 160, true),
    category: boundedText(params, "category", 100),
    sub: boundedText(params, "sub", 100),
    shop: boundedText(params, "shop", 100),
    brand: boundedText(params, "brand", 100),
    unit: boundedText(params, "unit", 80),
    minPrice: optionalNumber(params, "min"),
    maxPrice: optionalNumber(params, "max"),
    sort: VALID_SORTS.has(requestedSort) ? requestedSort : "trending",
    inStock: params.get("stock") === "1",
    hasCommunity: params.get("community") === "1",
    page,
    perPage,
  };
  const configuredConsensusWindow = Number(config["community.consensusWindowDays"] ?? 30);
  const consensusWindow = Math.min(365, Math.max(1, Number.isFinite(configuredConsensusWindow) ? configuredConsensusWindow : 30));
  const result = await getProductCards(country, query, consensusWindow);

  return NextResponse.json(result, {
    headers: {
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
