import { probePublicResource } from "./scraper";

const TIMEOUT_MS = 6_000;
const MAX_BYTES = 12 * 1024 * 1024;

export type ImageCheck = { ok: boolean; status: number | null; contentType: string | null; bytes: number | null; reason?: string };

export async function checkImageSrc(raw: string): Promise<ImageCheck> {
  try {
    const response = await probePublicResource(raw, { timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES });
    const ok = response.status >= 200 && response.status < 300 && response.contentType.startsWith("image/") && (response.bytes == null || response.bytes <= MAX_BYTES);
    return { ok, status: response.status, contentType: response.contentType || null, bytes: response.bytes, reason: ok ? response.method : response.status >= 400 ? `HTTP ${response.status}` : "not an image" };
  } catch (error) {
    return { ok: false, status: null, contentType: null, bytes: null, reason: error instanceof Error ? error.message : "unreachable / timeout" };
  }
}

export function describeCheck(url: string, check: ImageCheck): string {
  const short = url.length > 60 ? `${url.slice(0, 57)}…` : url;
  return check.ok ? `image OK (${check.reason}) — ${short}` : `image check FAILED (${check.reason ?? "unknown"}) — ${short}`;
}
