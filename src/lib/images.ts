// Product image handling — URL-ONLY storage policy.
//
// The site NEVER stores, mirrors or re-encodes provider images. Adapters hand
// us image source URLs at sync time; each URL is load-checked server-side
// (HEAD, GET fallback for servers that reject HEAD or mislabel it) and only
// URLs that actually respond with an image are kept on the product/listing
// rows. The browser renders the URL directly; if it ever fails client-side
// the UI falls back to the product emoji (see <ProductImage/>).
//
// Future expansion: Listing.imageUrls keeps EVERY source URL seen so far
// (JSON array) — additional providers, CDN mirrors or higher-res variants can
// be added without touching the schema.

const CHECK_TIMEOUT_MS = 6000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // remember a URL's verdict for 24h
const MAX_BYTES = 12 * 1024 * 1024; // ignore absurd payloads

export type ImageCheck = {
  ok: boolean;
  status: number | null;
  contentType: string | null;
  bytes: number | null;
  reason?: string;
};

// in-memory verdict cache (per process)
const verdicts = new Map<string, { check: ImageCheck; at: number }>();

export function isProbablyImageUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

async function timedFetch(url: string, init: RequestInit, timeoutMs: number): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "user-agent": "MyPriceLensBot/1.0 (+image-check)",
        ...(init.headers ?? {}),
      },
      redirect: "follow",
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Does this URL actually load and serve an image? (HEAD → GET fallback)
export async function checkImageSrc(url: string, opts: { fresh?: boolean } = {}): Promise<ImageCheck> {
  if (!isProbablyImageUrl(url)) {
    return { ok: false, status: null, contentType: null, bytes: null, reason: "invalid URL" };
  }

  const cached = verdicts.get(url);
  if (!opts.fresh && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.check;
  }

  // 1) HEAD — cheap when supported
  let res = await timedFetch(url, { method: "HEAD" }, CHECK_TIMEOUT_MS);
  let via = "HEAD";

  // 2) Some CDNs reject HEAD or answer it with the wrong content-type —
  //    confirm with a tiny ranged GET before giving up.
  const looksGood = (r: Response | null) =>
    !!r &&
    r.ok &&
    !!r.headers.get("content-type") &&
    r.headers.get("content-type")!.startsWith("image/");

  if (!looksGood(res)) {
    res = await timedFetch(url, { method: "GET", headers: { range: `bytes=0-2047` } }, CHECK_TIMEOUT_MS);
    via = "GET";
  }

  let check: ImageCheck;
  if (!res) {
    check = { ok: false, status: null, contentType: null, bytes: null, reason: "unreachable / timeout" };
  } else if (!res.ok) {
    check = { ok: false, status: res.status, contentType: res.headers.get("content-type"), bytes: null, reason: `HTTP ${res.status}` };
  } else {
    const ct = res.headers.get("content-type");
    const len = Number(res.headers.get("content-length") ?? "0") || null;
    // ranged GET — read the tiny body fully so the socket is released
    try { await res.arrayBuffer(); } catch { /* body not needed */ }
    if (ct && !ct.startsWith("image/")) {
      check = { ok: false, status: res.status, contentType: ct, bytes: len, reason: `content-type ${ct}` };
    } else if (len != null && len > MAX_BYTES) {
      check = { ok: false, status: res.status, contentType: ct, bytes: len, reason: "too large" };
    } else {
      check = { ok: true, status: res.status, contentType: ct, bytes: len, reason: via };
    }
  }

  verdicts.set(url, { check, at: Date.now() });
  return check;
}

// Describe a check result for sync logs.
export function describeCheck(url: string, check: ImageCheck): string {
  const short = url.length > 60 ? url.slice(0, 57) + "…" : url;
  return check.ok
    ? `image OK (${check.reason}) — ${short}`
    : `image check FAILED (${check.reason ?? "unknown"}) — ${short}`;
}

export function clearImageVerdicts() {
  verdicts.clear();
}
