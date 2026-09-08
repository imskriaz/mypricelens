import { probePublicResource } from "./scraper";

const TIMEOUT_MS = 6_000;
const MAX_BYTES = 12 * 1024 * 1024;
const CACHE_TTL_MS = 24 * 60 * 60 * 1_000;
const CACHE_CAPACITY = 512;

export type ImageCheck = { ok: boolean; status: number | null; contentType: string | null; bytes: number | null; reason?: string };
type ResourceProbe = typeof probePublicResource;

/** Create a bounded image checker. The probe is injectable so the worker's
 * network policy remains testable without bypassing its SSRF boundary. */
export function createImageChecker(
  probe: ResourceProbe = probePublicResource,
  options: { ttlMs?: number; capacity?: number; now?: () => number } = {},
) {
  const ttlMs = options.ttlMs ?? CACHE_TTL_MS;
  const capacity = options.capacity ?? CACHE_CAPACITY;
  const now = options.now ?? Date.now;
  const verdicts = new Map<string, { expiresAt: number; value: Promise<ImageCheck> }>();

  const check = async (raw: string, checkOptions: { fresh?: boolean } = {}): Promise<ImageCheck> => {
    let url: URL;
    try { url = new URL(raw); } catch { return { ok: false, status: null, contentType: null, bytes: null, reason: "invalid URL" }; }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) {
      return { ok: false, status: null, contentType: null, bytes: null, reason: "invalid URL" };
    }
    const key = url.toString();
    const current = now();
    const cached = verdicts.get(key);
    if (!checkOptions.fresh && cached && cached.expiresAt > current) {
      verdicts.delete(key); verdicts.set(key, cached);
      return cached.value;
    }
    verdicts.delete(key);
    const value = (async (): Promise<ImageCheck> => {
      try {
        const response = await probe(key, { timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES, contentTypePrefix: "image/" });
        const ok = response.status >= 200 && response.status < 300 && response.contentType.startsWith("image/") && (response.bytes == null || response.bytes <= MAX_BYTES);
        return { ok, status: response.status, contentType: response.contentType || null, bytes: response.bytes, reason: ok ? response.method : response.status >= 400 ? `HTTP ${response.status}` : "not an image" };
      } catch (error) {
        return { ok: false, status: null, contentType: null, bytes: null, reason: error instanceof Error ? error.message : "unreachable / timeout" };
      }
    })();
    verdicts.set(key, { expiresAt: current + ttlMs, value });
    while (verdicts.size > Math.max(1, capacity)) verdicts.delete(verdicts.keys().next().value!);
    return value;
  };
  return { check, clear: () => verdicts.clear(), size: () => verdicts.size };
}

const defaultChecker = createImageChecker();
export async function checkImageSrc(raw: string, options: { fresh?: boolean } = {}): Promise<ImageCheck> {
  return defaultChecker.check(raw, options);
}
export function clearImageVerdicts() { defaultChecker.clear(); }

export function describeCheck(url: string, check: ImageCheck): string {
  const short = url.length > 60 ? `${url.slice(0, 57)}…` : url;
  return check.ok ? `image OK (${check.reason}) — ${short}` : `image check FAILED (${check.reason ?? "unknown"}) — ${short}`;
}
