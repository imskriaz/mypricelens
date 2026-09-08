import { chromium, type Browser } from "playwright-core";
import { access, chmod, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { assertPublicUrl, fetchPublicDocument, scrapeDocument, scrapePage, type ScrapeConfig, type ScrapeResult } from "../scraper";

const MAX_RENDERED_BYTES = 2_000_000;
let browserPromise: Promise<Browser> | null = null;

async function browser(): Promise<Browser> {
  if (process.env.IMPORT_WORKER_CHILD !== "1") throw new Error("Browser harvesting may run only inside the dedicated import worker");
  if (!browserPromise) {
    const executablePath = process.env.CHROMIUM_EXECUTABLE_PATH?.trim() || chromium.executablePath();
    browserPromise = chromium.launch({ headless: true, executablePath, args: ["--disable-dev-shm-usage", "--no-sandbox"] });
  }
  return browserPromise;
}

function browserEligible(error: unknown): boolean {
  return error instanceof Error && /JS_CHALLENGE|checking your browser|just a moment/i.test(error.message) && !/CAPTCHA/i.test(error.message);
}

function assertNoHumanChallenge(html: string) {
  const sample = html.slice(0, 250_000);
  if (/(?:id|class)=["'][^"']*captcha|g-recaptcha|hcaptcha/i.test(sample)) throw new Error("CAPTCHA: provider requires human verification");
  if (/<title[^>]*>[^<]*(?:access denied|forbidden)/i.test(sample)) throw new Error("ACCESS_DENIED: provider denied browser access");
}

export async function renderPublicDocument(rawUrl: string, timeoutMs = 20_000, options: BrowserOptions = {}) {
  return renderWithBrowser(rawUrl, timeoutMs, options);
}

export type BrowserBootstrapStep =
  | { action: "click"; selector: string }
  | { action: "fill" | "select"; selector: string; valueFromEnv: string }
  | { action: "wait"; milliseconds: number };
type BrowserOptions = { sessionKey?: string; discoverApi?: boolean; allowedHosts?: string[]; locale?: string; timezoneId?: string; fallbackOnAccessDenied?: boolean; bootstrapSteps?: BrowserBootstrapStep[] };

function browserFallbackEligible(error: unknown, options: BrowserOptions): boolean {
  if (browserEligible(error)) return true;
  return options.fallbackOnAccessDenied === true && error instanceof Error && /ACCESS_DENIED|HTTP 403|forbidden/i.test(error.message);
}
function safeSessionPath(key: string): string {
  return resolve(process.env.IMPORT_SESSION_DIR?.trim() || resolve(process.cwd(), ".sessions"), `${key.replace(/[^a-zA-Z0-9_.-]/g, "_").slice(0, 120)}.json`);
}

function safeApiCandidate(raw: string): string | null {
  try {
    const url = new URL(raw);
    const segments = url.pathname.split("/");
    if (segments.some((segment) => /(?:token|auth|session|signature|secret|api[-_]?key)[=_:-]/i.test(decodeURIComponent(segment)))) return null;
    const keys = [...url.searchParams.keys()].filter((key) => !/token|key|auth|session|signature|secret|code/i.test(key)).slice(0, 20);
    url.search = "";
    for (const key of keys) url.searchParams.append(key, "{value}");
    return url.toString().slice(0, 2_000);
  } catch { return null; }
}

async function persistSession(context: Awaited<ReturnType<Browser["newContext"]>>, storagePath: string) {
  await mkdir(resolve(storagePath, ".."), { recursive: true, mode: 0o700 });
  await context.storageState({ path: storagePath });
  await chmod(storagePath, 0o600).catch(() => undefined);
}

async function renderWithBrowser(rawUrl: string, timeoutMs = 20_000, options: BrowserOptions = {}) {
  const start = await assertPublicUrl(rawUrl);
  const storagePath = options.sessionKey ? safeSessionPath(options.sessionKey) : undefined;
  const storageState = storagePath && await access(storagePath).then(() => storagePath).catch(() => undefined);
  const context = await (await browser()).newContext({ locale: options.locale ?? "en-US", timezoneId: options.timezoneId ?? "UTC", serviceWorkers: "block", ...(storageState ? { storageState } : {}) });
  const apiCandidates = new Set<string>();
  context.on("response", (response) => {
    if (!options.discoverApi || !/json|javascript/i.test(response.headers()["content-type"] ?? "")) return;
    try {
      const candidate = new URL(response.url());
      const allowed = options.allowedHosts?.some((host) => candidate.hostname.toLowerCase() === host.toLowerCase() || candidate.hostname.toLowerCase().endsWith(`.${host.toLowerCase()}`)) ?? candidate.origin === start.origin;
      const safe = allowed ? safeApiCandidate(candidate.toString()) : null;
      if (safe) apiCandidates.add(safe);
    } catch { /* ignore malformed third-party responses */ }
  });
  await context.route("**/*", async (route) => {
    const requestUrl = route.request().url();
    if (/^(?:data|blob):/i.test(requestUrl)) return route.continue();
    try { await assertPublicUrl(requestUrl); await route.continue(); }
    catch { await route.abort("blockedbyclient"); }
  });
  const page = await context.newPage();
  try {
    await page.goto(start.toString(), { waitUntil: "domcontentloaded", timeout: Math.max(1_000, Math.min(120_000, timeoutMs)) });
    for (const step of options.bootstrapSteps?.slice(0, 12) ?? []) {
      if (step.action === "wait") { await page.waitForTimeout(Math.max(0, Math.min(5_000, step.milliseconds))); continue; }
      if (!step.selector || step.selector.length > 250 || /(?:javascript:|xpath=|:has-text\()/i.test(step.selector)) throw new Error("DEFINITION_CONFIG: unsafe browser bootstrap selector");
      const locator = page.locator(step.selector).first();
      if (step.action === "click") await locator.click({ timeout: 10_000 });
      else {
        if (!/^[A-Z][A-Z0-9_]{2,80}$/.test(step.valueFromEnv)) throw new Error("DEFINITION_CONFIG: bootstrap values must reference a worker environment variable");
        const value = process.env[step.valueFromEnv];
        if (!value) throw new Error(`WORKER_CONFIG: ${step.valueFromEnv} is required for session bootstrap`);
        if (step.action === "fill") await locator.fill(value, { timeout: 10_000 });
        else await locator.selectOption(value, { timeout: 10_000 });
      }
    }
    await page.waitForTimeout(750);
    const finalUrl = await assertPublicUrl(page.url());
    const html = await page.content();
    if (Buffer.byteLength(html) > MAX_RENDERED_BYTES) throw new Error("Rendered page is larger than the 2 MB scrape limit");
    assertNoHumanChallenge(html);
    if (storagePath) await persistSession(context, storagePath);
    return { url: finalUrl.toString(), text: html, contentType: "text/html", apiCandidates: [...apiCandidates].slice(0, 40) };
  } finally { await context.close(); }
}

export type SessionRequestOptions = {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  allowedHosts?: string[];
};

export async function fetchSessionDocument(rawUrl: string, sessionKey: string, timeoutMs = 15_000, options: SessionRequestOptions = {}) {
  const start = await assertPublicUrl(rawUrl);
  const allowedHosts = options.allowedHosts?.map((host) => host.toLowerCase()) ?? [start.hostname.toLowerCase()];
  if (!allowedHosts.some((host) => start.hostname.toLowerCase() === host || start.hostname.toLowerCase().endsWith(`.${host}`))) {
    throw new Error("Configured API host is outside the definition host allowlist");
  }
  if (options.body && Buffer.byteLength(options.body) > 100_000) throw new Error("Provider API request is larger than the 100 KB limit");
  const headers = Object.fromEntries(Object.entries(options.headers ?? {}).filter(([key, value]) =>
    /^(?:accept|accept-language|content-type|x-requested-with|x-api-version|x-client-version)$/i.test(key) && typeof value === "string" && value.length <= 500));
  const storagePath = safeSessionPath(sessionKey);
  const storageState = await access(storagePath).then(() => storagePath).catch(() => undefined);
  const context = await (await browser()).newContext({ ...(storageState ? { storageState } : {}), serviceWorkers: "block" });
  try {
    const response = await context.request.fetch(start.toString(), {
      method: options.method ?? "GET",
      ...(options.body ? { data: options.body } : {}),
      timeout: Math.max(1_000, Math.min(120_000, timeoutMs)),
      maxRedirects: 0,
      headers: { accept: "application/json, text/plain;q=0.9", ...headers },
    });
    const finalUrl = await assertPublicUrl(response.url());
    if (!allowedHosts.some((host) => finalUrl.hostname.toLowerCase() === host || finalUrl.hostname.toLowerCase().endsWith(`.${host}`))) throw new Error("Configured API redirected outside the definition host allowlist");
    if (!response.ok()) throw new Error(`Configured API returned HTTP ${response.status()}`);
    const text = await response.text();
    if (Buffer.byteLength(text) > MAX_RENDERED_BYTES) throw new Error("Configured API response exceeds the 2 MB limit");
    if (!/json|text\/plain/i.test(response.headers()["content-type"] ?? "")) throw new Error("Configured API did not return JSON");
    JSON.parse(text);
    await persistSession(context, storagePath);
    return { url: finalUrl.toString(), text, contentType: response.headers()["content-type"] ?? "application/json" };
  } finally { await context.close(); }
}

export async function fetchHarvestDocument(rawUrl: string, timeoutMs: number, allowBrowserFallback: boolean, options: BrowserOptions = {}) {
  try { return { document: await fetchPublicDocument(rawUrl, timeoutMs), strategy: "HTTP" as const }; }
  catch (error) {
    if (!allowBrowserFallback || !browserFallbackEligible(error, options)) throw error;
    return { document: await renderPublicDocument(rawUrl, timeoutMs, options), strategy: "BROWSER" as const };
  }
}

export async function scrapeHarvestPage(rawUrl: string, config: Partial<ScrapeConfig>, timeoutMs: number, allowBrowserFallback: boolean, options: BrowserOptions = {}): Promise<{ page: ScrapeResult; strategy: "HTTP" | "BROWSER"; apiCandidates?: string[] }> {
  try { return { page: await scrapePage(rawUrl, config, timeoutMs), strategy: "HTTP" }; }
  catch (error) {
    if (!allowBrowserFallback || !browserFallbackEligible(error, options)) throw error;
    const rendered = await renderPublicDocument(rawUrl, timeoutMs, options);
    return { page: scrapeDocument(rendered.text, rendered.url, config, rendered.contentType), strategy: "BROWSER", apiCandidates: rendered.apiCandidates };
  }
}

export async function closeHarvestBrowser() {
  const active = browserPromise;
  browserPromise = null;
  if (active) await (await active).close();
}
