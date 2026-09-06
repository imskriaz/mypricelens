import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export type AiRuntimeStatus = {
  configured: boolean;
  provider: "z-ai" | "catalog";
  model: string | null;
};

export async function withAiDeadline<T>(work: Promise<T>, timeoutMs = 12_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("AI provider timeout")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let cached: { expiresAt: number; value: AiRuntimeStatus } | null = null;

/**
 * The bundled Z-AI SDK only accepts a JSON config file. Check the same paths
 * it uses without returning file contents, paths, or credentials to callers.
 */
export async function getAiRuntimeStatus(): Promise<AiRuntimeStatus> {
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const candidates = [
    join(process.cwd(), ".z-ai-config"),
    join(homedir(), ".z-ai-config"),
    "/etc/.z-ai-config",
  ];

  let configured = false;
  let model: string | null = null;
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(await readFile(/* turbopackIgnore: true */ candidate, "utf8")) as Record<string, unknown>;
      if (typeof parsed.baseUrl === "string" && parsed.baseUrl && typeof parsed.apiKey === "string" && parsed.apiKey) {
        configured = true;
        model = typeof parsed.model === "string" && parsed.model.trim() ? parsed.model.trim() : null;
        break;
      }
    } catch {
      // Missing or malformed configuration means catalog mode remains active.
    }
  }

  const value: AiRuntimeStatus = configured
    ? { configured: true, provider: "z-ai", model }
    : { configured: false, provider: "catalog", model: null };
  cached = { expiresAt: Date.now() + 30_000, value };
  return value;
}
