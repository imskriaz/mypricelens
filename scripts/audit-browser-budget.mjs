import { gzipSync } from "node:zlib";
import { chromium } from "playwright-core";

const baseUrl = process.env.AUDIT_BASE_URL ?? "http://127.0.0.1:3012";
const executablePath = process.env.AUDIT_BROWSER_PATH ?? chromium.executablePath();
const enforce = process.env.BROWSER_BUDGET_ENFORCE === "true";
const initialOnly = process.env.BROWSER_BUDGET_INITIAL_ONLY === "true";
const routeFilter = process.env.BROWSER_BUDGET_ROUTE;
const routes = [
  { path: "/bd", baselineGzip: 255_917, budgetGzip: 191_938 },
  { path: "/bd/marketplace/products", baselineGzip: 271_678, budgetGzip: 203_758 },
  { path: "/bd/activity", baselineGzip: 257_994, budgetGzip: 193_495 },
].filter((route) => !routeFilter || route.path === routeFilter);

if (!routes.length) {
  throw new Error(`Unknown BROWSER_BUDGET_ROUTE: ${routeFilter}`);
}

async function initialScripts(path) {
  const response = await fetch(`${baseUrl}${path}`, { headers: { "cache-control": "no-cache" } });
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  const html = await response.text();
  const sources = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((match) => match[1].replaceAll("&amp;", "&")))];
  const assets = await Promise.all(sources.map(async (source) => {
    const asset = await fetch(new URL(source, baseUrl));
    if (!asset.ok) throw new Error(`${source} returned ${asset.status}`);
    const body = Buffer.from(await asset.arrayBuffer());
    return { source, rawBytes: body.length, gzipBytes: gzipSync(body).length };
  }));
  return {
    htmlBytes: Buffer.byteLength(html),
    scripts: sources.length,
    rawScriptBytes: assets.reduce((sum, asset) => sum + asset.rawBytes, 0),
    gzipScriptBytes: assets.reduce((sum, asset) => sum + asset.gzipBytes, 0),
    largestScripts: assets.sort((a, b) => b.gzipBytes - a.gzipBytes).slice(0, 6),
  };
}

async function fiveSecondBrowser(path, mobile) {
  const browser = await chromium.launch({ headless: true, executablePath });
  try {
    const context = await browser.newContext(mobile
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__budgetVitals = { lcp: 0, cls: 0 };
      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        window.__budgetVitals.lcp = entries.at(-1)?.startTime ?? 0;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__budgetVitals.cls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    const started = performance.now();
    await page.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForTimeout(5_000);
    const result = await page.evaluate(() => {
      const resources = performance.getEntriesByType("resource");
      return {
        transferBytes: resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
        decodedBytes: resources.reduce((sum, entry) => sum + (entry.decodedBodySize || 0), 0),
        requests: resources.length,
        lcpMs: window.__budgetVitals?.lcp ?? null,
        cls: window.__budgetVitals?.cls ?? null,
      };
    });
    await context.close();
    return { ...result, elapsedMs: performance.now() - started };
  } finally {
    await browser.close();
  }
}

const results = [];
for (const route of routes) {
  const initial = await initialScripts(route.path);
  const reduction = 1 - initial.gzipScriptBytes / route.baselineGzip;
  results.push({
    route: route.path,
    initial,
    baselineGzip: route.baselineGzip,
    budgetGzip: route.budgetGzip,
    reductionPercent: Number((reduction * 100).toFixed(1)),
    desktop5s: initialOnly ? null : await fiveSecondBrowser(route.path, false),
    mobile5s: initialOnly ? null : await fiveSecondBrowser(route.path, true),
  });
}

console.log(JSON.stringify({ measuredAt: new Date().toISOString(), baseUrl, results }, null, 2));
const failures = results.filter((result) => result.initial.gzipScriptBytes > result.budgetGzip);
if (enforce && failures.length) {
  throw new Error(`Initial compressed-JS budget exceeded: ${failures.map((row) => `${row.route} ${row.initial.gzipScriptBytes}/${row.budgetGzip}`).join(", ")}`);
}
