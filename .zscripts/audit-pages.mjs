import { chromium } from "playwright-core";

const baseUrl = process.env.AUDIT_BASE_URL ?? "http://127.0.0.1:3012";
const executablePath = process.env.AUDIT_BROWSER_PATH ?? chromium.executablePath();
const auditEmail = process.env.AUDIT_EMAIL ?? "admin@pricelens.app";
const routeOverride = process.env.AUDIT_ROUTES?.split(",").map((route) => route.trim()).filter(Boolean);
const viewportOverride = process.env.AUDIT_VIEWPORT;
const interactionsOnly = process.env.AUDIT_INTERACTIONS_ONLY === "true";

const publicRoutes = [
  "/bd", "/in", "/pk", "/bd/marketplace/products", "/bd/marketplace/products/onion",
  "/bd/marketplace/services", "/bd/marketplace/offers",
  "/bd/trends/overview", "/bd/trends/changes",
  "/bd/community/shops", "/bd/community/manufacturers", "/bd/community/people", "/bd/community/chaldal",
  "/bd/activity", "/bd/cart",
  "/submit-source", "/support", "/login", "/offline",
  "/u/rahim",
];

const protectedRoutes = [
  "/me/activity", "/me/dashboard", "/me/tools/budget", "/me/tools/tracker", "/admin", "/admin/ads", "/admin/config",
  "/admin/feedback", "/admin/products", "/admin/shops",
  "/admin/sources", "/admin/support", "/admin/sync", "/admin/users",
];

const findings = [];
const routeEvidence = [];
const isProtectedRoute = (route) => route.startsWith("/me") || route.startsWith("/admin");
const publicTargets = routeOverride ? routeOverride.filter((route) => !isProtectedRoute(route)) : [...publicRoutes];
const protectedTargets = routeOverride ? routeOverride.filter(isProtectedRoute) : protectedRoutes;

function finding(route, issue) {
  findings.push(`${route}: ${issue}`);
}

async function signIn(context) {
  const requested = await context.request.post(`${baseUrl}/api/auth/otp/request`, {
    data: { email: auditEmail },
  });
  if (!requested.ok()) throw new Error(`OTP request returned ${requested.status()}`);
  const requestBody = await requested.json();
  if (!requestBody.devCode) {
    throw new Error("Local OTP display is disabled; protected-page audit cannot authenticate");
  }
  const verified = await context.request.post(`${baseUrl}/api/auth/otp/verify`, {
    data: { email: auditEmail, code: String(requestBody.devCode) },
  });
  if (!verified.ok()) throw new Error(`OTP verification returned ${verified.status()}`);
}

async function inspectRoute(page, route, viewport) {
  const consoleErrors = [];
  const failedRequests = [];
  const onConsole = (message) => {
    const text = message.text();
    if (message.type() === "error" && !text.includes("net::ERR_FAILED") && !text.includes("/_next/hmr")) consoleErrors.push(text);
  };
  const onRequestFailed = (request) => {
    const failure = request.failure()?.errorText ?? "request failed";
    // Next.js route prefetches are intentionally aborted when this audit moves
    // to the next route. They are not user-visible network failures.
    if (request.url().includes("_rsc=") || failure.includes("ERR_ABORTED")) return;
    failedRequests.push(`${request.method()} ${request.url()} (${failure})`);
  };
  page.on("console", onConsole);
  page.on("requestfailed", onRequestFailed);

  try {
    let response;
    try {
      response = await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    } catch (error) {
      finding(route, `${viewport}: navigation failed: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
      return;
    }
    await page.waitForTimeout(250);
    if (!response || response.status() >= 400) {
      finding(route, `navigation returned ${response?.status() ?? "no response"}`);
      return;
    }

    const result = await page.evaluate(() => {
      const visible = (element) => {
        const style = getComputedStyle(element);
        return style.display !== "none" && style.visibility !== "hidden" &&
          element.getClientRects().length > 0 && element.getAttribute("aria-hidden") !== "true";
      };
      const controls = [...document.querySelectorAll("input, textarea, select")]
        .filter((element) => visible(element) && element.getAttribute("type") !== "hidden");
      const unlabeledControls = controls
        .filter((element) => !element.labels?.length && !element.getAttribute("aria-label") && !element.getAttribute("aria-labelledby"))
        .map((element) => `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}`);
      const unnamedButtons = [...document.querySelectorAll("button")]
        .filter(visible)
        .filter((element) => !(element.textContent ?? "").trim() && !element.labels?.length && !element.getAttribute("aria-label") && !element.getAttribute("aria-labelledby") && !element.getAttribute("title"))
        .length;
      const invalidLinks = [...document.querySelectorAll("a")]
        .filter(visible)
        .filter((element) => {
          const href = element.getAttribute("href");
          return !href || href === "#" || href.startsWith("javascript:");
        })
        .map((element) => (element.textContent ?? "unnamed link").trim().slice(0, 60));
      const badImages = [...document.querySelectorAll("img")]
        .filter((element) => !element.hasAttribute("alt") || !element.hasAttribute("width") || !element.hasAttribute("height"))
        .length;
      const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
      const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
      const mainCount = document.querySelectorAll("main, [role=main]").length;
      const h1Count = document.querySelectorAll("h1").length;
      const overflowingElements = [...document.querySelectorAll("body *")]
        .filter(visible)
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.right > document.documentElement.clientWidth + 1 || rect.left < -1;
        })
        .slice(0, 8)
        .map((element) => `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}.${[...element.classList].slice(0, 3).join(".")}[${(element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 32)}]`);
      const overflowSources = [document.documentElement, document.body, ...document.querySelectorAll("body *")]
        .filter((element) => element.scrollWidth > element.clientWidth + 1 && !["auto", "scroll", "hidden", "clip"].includes(getComputedStyle(element).overflowX))
        .slice(0, 8)
        .map((element) => `${element.tagName.toLowerCase()}.${[...element.classList].slice(0, 4).join(".")}(${element.clientWidth}->${element.scrollWidth})[${(element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 50)}]`);
      return {
        title: document.title,
        mainCount,
        h1Count,
        unlabeledControls,
        unnamedButtons,
        invalidLinks,
        badImages,
        duplicateIds,
        overflowingElements,
        overflowSources,
        horizontalOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      };
    });

    routeEvidence.push({ route, viewport, title: result.title, status: response.status() });
    if (!result.title) finding(route, `${viewport}: missing document title`);
    if (result.mainCount !== 1) finding(route, `${viewport}: expected 1 main landmark, found ${result.mainCount}`);
    if (result.h1Count !== 1) finding(route, `${viewport}: expected 1 h1, found ${result.h1Count}`);
    if (result.unlabeledControls.length) finding(route, `${viewport}: unlabeled controls: ${result.unlabeledControls.join(", ")}`);
    if (result.unnamedButtons) finding(route, `${viewport}: ${result.unnamedButtons} unnamed button(s)`);
    if (result.invalidLinks.length) finding(route, `${viewport}: invalid links: ${result.invalidLinks.join(", ")}`);
    if (result.badImages) finding(route, `${viewport}: ${result.badImages} image(s) missing alt or dimensions`);
    if (result.duplicateIds.length) finding(route, `${viewport}: duplicate ids: ${result.duplicateIds.join(", ")}`);
    if (result.horizontalOverflow) finding(route, `${viewport}: horizontal page overflow (${result.overflowSources.join(", ")}; outside: ${result.overflowingElements.join(", ")})`);
    for (const error of consoleErrors) finding(route, `${viewport}: console error: ${error.slice(0, 180)}`);
    for (const failed of failedRequests) finding(route, `${viewport}: failed request: ${failed.slice(0, 180)}`);
  } finally {
    page.off("console", onConsole);
    page.off("requestfailed", onRequestFailed);
  }
}

async function inspectClientInteractions(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  try {
    const response = await page.goto(`${baseUrl}/bd`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (!response?.ok()) {
      finding("/bd", `interaction audit navigation returned ${response?.status() ?? "no response"}`);
      return;
    }
    await page.waitForTimeout(750);

    const themeButton = page.getByRole("button", { name: "Toggle theme" });
    const themeBefore = await page.locator("html").getAttribute("class");
    await themeButton.click();
    await page.waitForTimeout(100);
    const themeAfter = await page.locator("html").getAttribute("class");
    if (themeBefore === themeAfter) finding("/bd", "theme control did not update client state");

    await page.getByRole("link", { name: "Feedback & ideas", exact: true }).click();
    const feedbackDialog = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Feedback & ideas" }) });
    if (!(await feedbackDialog.isVisible()) || page.url() !== `${baseUrl}/bd`) {
      finding("/bd", "feedback link did not open an in-site modal");
    }
    await page.keyboard.press("Escape");

    await page.getByRole("link", { name: "Contact support", exact: true }).click();
    const supportDialog = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Contact support" }) });
    if (!(await supportDialog.isVisible()) || page.url() !== `${baseUrl}/bd`) {
      finding("/bd", "support link did not open an in-site modal");
    }
    await page.keyboard.press("Escape");

    const healthResponse = await context.request.get(`${baseUrl}/api/health`);
    const health = healthResponse.ok() ? await healthResponse.json() : null;
    if (!healthResponse.ok() || health?.ok !== true || health?.database !== "ok") {
      finding("/api/health", `invalid health contract (${healthResponse.status()})`);
    }
    const authState = await context.request.get(`${baseUrl}/api/auth/me`);
    if (!authState.ok()) finding("/api/auth/me", `anonymous auth state returned ${authState.status()}`);
    for (const endpoint of ["preview", "map"]) {
      const denied = await context.request.post(`${baseUrl}/api/scrape/${endpoint}`, { data: { url: "https://example.com" } });
      if (denied.status() !== 403) finding(`/api/scrape/${endpoint}`, `anonymous request returned ${denied.status()} instead of 403`);
    }
    const cronDenied = await context.request.get(`${baseUrl}/api/cron/sync`);
    if (cronDenied.status() !== 401) finding("/api/cron/sync", `anonymous request returned ${cronDenied.status()} instead of 401`);

    // Prove the service worker serves a public price snapshot offline without
    // ever caching account, support, or admin responses.
    await page.goto(`${baseUrl}/bd`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(750);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(750);
    const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
    if (!controlled) {
      finding("/offline", "service worker did not control the production page after reload");
    } else {
      await page.evaluate(async () => { await fetch("/api/offline/snapshot?country=bd"); });
      await page.goto(`${baseUrl}/offline`, { waitUntil: "networkidle" });
      await page.getByRole("heading", { name: /Saved Bangladesh prices/ }).waitFor({ state: "visible", timeout: 10_000 });
      const cacheState = await page.evaluate(async () => ({
        keys: await caches.keys(),
        snapshot: Boolean(await caches.match("/api/offline/snapshot?country=bd")),
        offlinePage: Boolean(await caches.match("/offline")),
      }));
      await context.setOffline(true);
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: /Saved Bangladesh prices/ }).waitFor({ state: "visible", timeout: 10_000 }).catch(() => {});
      if (!(await page.getByRole("heading", { name: /Saved Bangladesh prices/ }).isVisible())) {
        const body = (await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 240);
        finding("/offline", `saved public prices were unavailable offline; cache=${JSON.stringify(cacheState)}; body=${body}`);
      }
      await context.setOffline(false);
    }

    for (const retired of [
      "/dash", "/tools", "/feedback", "/me", "/bd/exchange", "/bd/price-changes", "/bd/shops",
      "/bd/products", "/bd/providers", "/bd/market", "/bd/trends", "/bd/community",
    ]) {
      const retiredResponse = await context.request.get(`${baseUrl}${retired}`, { maxRedirects: 0 });
      if (retiredResponse.status() !== 404) finding(retired, `retired route returned ${retiredResponse.status()} instead of 404`);
    }
  } catch (error) {
    finding("/bd", `interaction audit failed: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ headless: true, executablePath });
try {
  if (!routeOverride) {
    const response = await fetch(`${baseUrl}/api/exchange?country=bd`);
    if (response.ok) {
      const payload = await response.json();
      const offerId = payload.offers?.[0]?.id;
      if (offerId) publicTargets.push(`/bd/marketplace/offers/${offerId}`);
    } else {
      finding("/api/exchange", `offer discovery returned ${response.status}`);
    }
  }
  const viewports = interactionsOnly ? [] : [
    { name: "desktop", width: 1440, height: 1000 },
    { name: "mobile", width: 390, height: 844 },
  ].filter((viewport) => !viewportOverride || viewport.name === viewportOverride);
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport });
    await context.route("**/*", async (route) => {
      if (route.request().url().includes("_rsc=")) await route.abort();
      else await route.continue();
    });
    const page = await context.newPage();
    for (const route of publicTargets) await inspectRoute(page, route, viewport.name);
    const protectedForViewport = [...protectedTargets];
    if (protectedForViewport.length) {
      await signIn(context);
      if (!routeOverride) {
        const ticketResponse = await context.request.get(`${baseUrl}/api/tickets`);
        if (ticketResponse.ok()) {
          const payload = await ticketResponse.json();
          const ticketId = payload.tickets?.[0]?.id;
          if (ticketId) protectedForViewport.push(`/support/${ticketId}`);
        } else {
          finding("/api/tickets", `${viewport.name}: ticket discovery returned ${ticketResponse.status()}`);
        }
      }
    }
    for (const route of protectedForViewport) await inspectRoute(page, route, viewport.name);
    await context.close();
  }
  if (!routeOverride) await inspectClientInteractions(browser);
} finally {
  await browser.close();
}

console.log(`Audited ${routeEvidence.length} rendered route/viewport combinations.`);
if (findings.length) {
  console.error(findings.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Web audit passed.");
}
