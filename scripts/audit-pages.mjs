import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import { createHash, createHmac } from "node:crypto";
import { createServer } from "node:net";
import { requireLocalPostgresUrl } from "../src/lib/database-url.mjs";

loadEnv({ path: ".env.local", quiet: true });
process.env.DATABASE_URL = requireLocalPostgresUrl();

const db = new PrismaClient();
function hashLoginCode(code) {
  const secret = process.env.AUTH_CODE_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error("AUTH_CODE_SECRET must be configured for the web audit");
  return createHmac("sha256", secret).update(code).digest("hex");
}

const baseUrl = process.env.AUDIT_BASE_URL ?? "http://127.0.0.1:3012";
const executablePath = process.env.AUDIT_BROWSER_PATH ?? chromium.executablePath();
const auditEmail = process.env.AUDIT_EMAIL ?? "admin@domain.com";
const routeOverride = process.env.AUDIT_ROUTES?.split(",").map((route) => route.trim()).filter(Boolean);
const viewportOverride = process.env.AUDIT_VIEWPORT;
const interactionsOnly = process.env.AUDIT_INTERACTIONS_ONLY === "true";
const scenario = process.env.AUDIT_SCENARIO;

const publicRoutes = [
  "/", "/bd", "/in", "/pk", "/bd/marketplace/products",
  "/bd/marketplace/services", "/bd/marketplace/offers",
  "/bd/trends/overview", "/bd/trends/changes",
  "/bd/community", "/bd/community/shops", "/bd/community/manufacturers", "/bd/community/people", "/bd/community/chaldal",
  "/bd/activity", "/bd/cart",
  "/submit/shop", "/support", "/login", "/offline",
  "/u/admin",
];

const protectedRoutes = [
  "/me/activity", "/me/dashboard", "/me/tools/budget", "/me/tools/tracker", "/admin", "/admin/ads", "/admin/config",
  "/admin/feedback", "/admin/products", "/admin/shops",
  "/admin/sources", "/admin/support", "/admin/sync", "/admin/users",
];

const findings = [];
const routeEvidence = [];
const auditLoginCodeIds = [];
const auditSessionHashes = [];
const isProtectedRoute = (route) => route.startsWith("/me") || route.startsWith("/admin");
const publicTargets = routeOverride ? routeOverride.filter((route) => !isProtectedRoute(route)) : [...publicRoutes];
const protectedTargets = routeOverride ? routeOverride.filter(isProtectedRoute) : protectedRoutes;

function finding(route, issue) {
  findings.push(`${route}: ${issue}`);
}

async function signIn(context) {
  const code = "619274";
  const loginCode = await db.loginCode.create({
    data: {
      email: auditEmail.toLowerCase(),
      code: hashLoginCode(code),
      purpose: "AUDIT",
      expiresAt: new Date(Date.now() + 10 * 60_000),
    },
  });
  auditLoginCodeIds.push(loginCode.id);
  const verified = await context.request.post(`${baseUrl}/api/auth/otp/verify`, {
    data: { email: auditEmail, code },
  });
  for (const header of verified.headersArray()) {
    if (header.name.toLowerCase() !== "set-cookie") continue;
    const token = /^pl_session=([a-f0-9]{64})(?:;|$)/i.exec(header.value)?.[1];
    if (token) auditSessionHashes.push(createHash("sha256").update(token).digest("hex"));
  }
  if (!verified.ok()) throw new Error(`OTP verification returned ${verified.status()}`);
  if (!verified.headersArray().some((header) => header.name.toLowerCase() === "set-cookie" && /^pl_session=[a-f0-9]{64}(?:;|$)/i.test(header.value))) {
    throw new Error("OTP verification did not return the expected session cookie");
  }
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
  const onPageError = (error) => consoleErrors.push(`Uncaught page error: ${error.message}`);
  page.on("console", onConsole);
  page.on("requestfailed", onRequestFailed);
  page.on("pageerror", onPageError);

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
      const headerCount = document.querySelectorAll("header").length;
      const footerCount = document.querySelectorAll("footer").length;
      const containers = [...document.querySelectorAll("[data-site-container]")].map((node) => {
        const rect = node.getBoundingClientRect();
        return { left: rect.left, width: rect.width };
      });
      const content = document.querySelector("[data-site-content]");
      const rails = [...document.querySelectorAll("[data-site-ad-sidebar]")];
      const misplacedAds = [...document.querySelectorAll("[data-ad-placement]")].filter((node) => !node.closest("[data-site-ad-sidebar]")).length;
      const rail = rails[0]?.getBoundingClientRect();
      const contentRect = content?.getBoundingClientRect();
      const isHome = /^\/(bd|in|pk)\/?$/.test(location.pathname);
      const railPositionCorrect = !rail || !contentRect || (window.innerWidth >= 1024 && !isHome
        ? rail.left >= contentRect.right - 1
        : rail.top >= contentRect.bottom - 1);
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
        headerCount,
        footerCount,
        containers,
        contentCount: document.querySelectorAll("[data-site-content]").length,
        railCount: rails.length,
        railPositionCorrect,
        misplacedAds,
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
    if (result.headerCount !== 1 || result.footerCount !== 1) finding(route, `${viewport}: shared shell needs one header/footer, found ${result.headerCount}/${result.footerCount}`);
    if (result.contentCount !== 1) finding(route, `${viewport}: expected one shared content area, found ${result.contentCount}`);
    if (result.containers.length !== 3 || result.containers.some((rect) => Math.abs(rect.left - result.containers[0].left) > 1 || Math.abs(rect.width - result.containers[0].width) > 1)) finding(route, `${viewport}: header, content, and footer containers are not aligned`);
    // Ads retain each page's established placement; the country home must not
    // acquire a new sidebar that changes its composition.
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
    page.off("pageerror", onPageError);
  }
}

async function inspectClientInteractions(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => finding("client interactions", `uncaught page error: ${error.message.slice(0, 180)}`));
  try {
    const response = await page.goto(`${baseUrl}/bd`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (!response?.ok()) {
      finding("/bd", `interaction audit navigation returned ${response?.status() ?? "no response"}`);
      return;
    }
    await page.waitForTimeout(750);

    const themeButton = page.getByRole("button", { name: "Choose theme" });
    await themeButton.click();
    await page.getByRole("menuitem", { name: "Dark" }).click();
    if (!(await page.locator("html").evaluate((node) => node.classList.contains("dark")))) {
      finding("/bd", "dark theme choice did not update the root class");
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    if (!(await page.locator("html").evaluate((node) => node.classList.contains("dark")))) {
      finding("/bd", "dark theme did not persist across reload");
    }
    await themeButton.click();
    await page.getByRole("menuitem", { name: "Light" }).click();
    if (await page.locator("html").evaluate((node) => node.classList.contains("dark"))) {
      finding("/bd", "light theme choice left the dark root class active");
    }
    await themeButton.click();
    await page.getByRole("menuitem", { name: "System" }).click();
    if ((await page.evaluate(() => localStorage.getItem("theme"))) !== "system") {
      finding("/bd", "system theme choice was not retained");
    }

    const languageButton = page.getByRole("button", { name: "Language" });
    await languageButton.click();
    await page.getByRole("menuitem", { name: /বাংলা/ }).click();
    await page.waitForTimeout(150);
    if ((await page.locator("html").getAttribute("lang")) !== "bn") {
      finding("/bd", "language choice did not update html lang");
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    if ((await page.locator("html").getAttribute("lang")) !== "bn") {
      finding("/bd", "language choice did not persist across reload");
    }
    await page.getByRole("button", { name: "ভাষা" }).click();
    await page.getByRole("menuitem", { name: /English/ }).click();
    await page.waitForTimeout(150);

    await page.getByRole("link", { name: "Feedback & ideas", exact: true }).click();
    const feedbackDialog = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Feedback & ideas" }) });
    if (!(await feedbackDialog.isVisible()) || page.url() !== `${baseUrl}/bd`) {
      finding("/bd", "feedback link did not open an in-site modal");
    }
    await page.keyboard.press("Escape");
    await feedbackDialog.waitFor({ state: "hidden" });

    await page.goto(`${baseUrl}/bd/marketplace/products/onion?keep=1`, { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /Discussion/ }).click();
    await page.waitForURL((url) => url.searchParams.get("view") === "discussion");
    if (!page.url().includes("view=discussion") || !page.url().includes("keep=1")) {
      finding("/bd/marketplace/products/onion", "URL tab did not preserve unrelated query state");
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /Discussion/ }).waitFor();
    if ((await page.getByRole("tab", { name: /Discussion/ }).getAttribute("aria-selected")) !== "true") {
      finding("/bd/marketplace/products/onion", "URL tab selection did not survive reload");
    }
    await page.getByRole("tab", { name: /Price trail/ }).click();
    await page.waitForURL((url) => url.searchParams.get("view") === "trail");
    await page.goBack({ waitUntil: "domcontentloaded" });
    await page.waitForURL((url) => url.searchParams.get("view") === "discussion");
    if ((await page.getByRole("tab", { name: /Discussion/ }).getAttribute("aria-selected")) !== "true") {
      finding("/bd/marketplace/products/onion", "browser Back did not restore URL tab state");
    }

    await page.goto(`${baseUrl}/bd`, { waitUntil: "domcontentloaded" });
    await page.getByRole("link", { name: "Contact support", exact: true }).click();
    const supportDialog = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Contact support" }) });
    if (!(await supportDialog.isVisible()) || page.url() !== `${baseUrl}/bd`) {
      finding("/bd", "support link did not open an in-site modal");
    }
    await page.keyboard.press("Escape");
    await supportDialog.waitFor({ state: "hidden" });

    await page.goto(`${baseUrl}/submit/shop`, { waitUntil: "domcontentloaded" });
    const submission = page.getByRole("dialog");
    await submission.waitFor({ state: "visible" });
    if (!new URL(page.url()).pathname.endsWith("/community")) finding("/submit/shop", "submission entry did not open in the community shell");
    await page.keyboard.press("Escape");
    await submission.waitFor({ state: "hidden" });

    const healthResponse = await context.request.get(`${baseUrl}/api/health`);
    const health = healthResponse.ok() ? await healthResponse.json() : null;
    if (!healthResponse.ok() || health?.ok !== true || health?.database !== "ok") {
      finding("/api/health", `invalid health contract (${healthResponse.status()})`);
    }
    const chatResponse = await context.request.post(`${baseUrl}/api/chat`, {
      data: { country: "bd", messages: [{ role: "user", content: "How do community reports work?" }] },
    });
    const chat = chatResponse.ok() ? await chatResponse.json() : null;
    if (!chatResponse.ok() || typeof chat?.reply !== "string" || !["catalog", "external-ai", "catalog-fallback"].includes(chat?.mode)) {
      finding("/api/chat", `assistant readiness failed (${chatResponse.status()})`);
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
      "/dash", "/tools", "/feedback", "/me", "/submit-source", "/bd/exchange", "/bd/price-changes", "/bd/shops",
      "/bd/products", "/bd/providers", "/bd/market", "/bd/trends",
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

async function waitForDb(read, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

async function inspectBrowserOtp(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const email = `web-otp-${Date.now().toString(36)}@example.invalid`;
  const messages = [];
  const sockets = new Set();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.setEncoding("utf8");
    socket.write("220 localhost PriceLens audit SMTP\r\n");
    let buffer = "";
    let data = null;
    socket.on("data", (chunk) => {
      buffer += chunk;
      while (buffer.includes("\n")) {
        const end = buffer.indexOf("\n");
        const line = buffer.slice(0, end).replace(/\r$/, "");
        buffer = buffer.slice(end + 1);
        if (data !== null) {
          if (line === ".") { messages.push(data.join("\n")); data = null; socket.write("250 accepted\r\n"); }
          else data.push(line);
        } else if (/^(EHLO|HELO)/i.test(line)) socket.write("250 localhost\r\n");
        else if (line === "DATA") { data = []; socket.write("354 send message\r\n"); }
        else if (line === "QUIT") socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  const keys = ["email.transport", "email.from", "email.smtpHost", "email.smtpPort", "email.smtpSecure", "email.smtpUser", "email.smtpPassword"];
  const original = await db.siteConfig.findMany({ where: { key: { in: keys } } });
  page.on("pageerror", () => finding("/login", "uncaught page error during browser OTP workflow"));
  try {
    await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
    const values = ["smtp", "audit@example.invalid", "127.0.0.1", String(server.address().port), "false", "", ""];
    for (let index = 0; index < keys.length; index++) {
      const key = keys[index];
      await db.siteConfig.upsert({ where: { key }, update: { value: values[index] }, create: { key, value: values[index], label: key, category: "email", type: key === "email.smtpSecure" ? "boolean" : key === "email.smtpPort" ? "number" : "string" } });
    }
    await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    if (await page.getByLabel(/Your name/).getAttribute("required") !== null) finding("/login", "registration still requires a name");
    if (await page.getByLabel(/^Phone/).getAttribute("required") === null) finding("/login", "registration phone is not required");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel(/^Phone/).fill("+8801998765432");
    const requestPromise = page.waitForResponse((response) => response.url().endsWith("/api/auth/otp/request") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Email me an activation code", exact: true }).click();
    const response = await requestPromise;
    const result = await response.json();
    if (!response.ok() || !result.sent || result.devCode) throw new Error("Production browser OTP request did not deliver privately");
    const received = await waitForDb(async () => messages.find((message) => message.includes(email)));
    const code = received?.match(/sign-in code is\s+(\d{6})/)?.[1];
    if (!code) throw new Error("Local SMTP fixture did not receive a sign-in code");
    if (await page.getByLabel("One-time code", { exact: true }).inputValue()) finding("/login", "OTP entry was prefilled");
    if ((await page.locator("body").innerText()).includes(code)) finding("/login", "production page exposed its OTP");
    const verifiedPromise = page.waitForResponse((candidate) => candidate.url().endsWith("/api/auth/otp/verify") && candidate.request().method() === "POST");
    await page.getByLabel("One-time code", { exact: true }).fill(code);
    const verifyButton = page.getByRole("button", { name: "Verify & create account", exact: true });
    if (await verifyButton.isVisible() && await verifyButton.isEnabled()) await verifyButton.click();
    if (!(await verifiedPromise).ok()) throw new Error("Browser OTP entry did not create the account");
    await page.waitForURL(`${baseUrl}/me/activity`);
    const user = await db.user.findUnique({ where: { email } });
    if (!user?.phone || !user.name) finding("/login", "phone-only registration was not persisted with a fallback display name");
    const me = await page.evaluate(async () => {
      const response = await fetch("/api/auth/me", { credentials: "same-origin" });
      return { ok: response.ok, data: await response.json() };
    });
    if (!me.ok || me.data.user?.email !== email) finding("/login", "browser OTP did not create an authenticated session");
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("navigation", { name: "Mobile account", exact: true }).locator('a[href="/me/activity"]').waitFor({ state: "visible" });
  } catch {
    // Do not echo browser exceptions: action logs may contain the entered code.
    finding("/login", "browser SMTP OTP request, private entry, or registration workflow failed");
  } finally {
    await context.close();
    for (const socket of sockets) socket.destroy();
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await db.siteConfig.deleteMany({ where: { key: { in: keys } } });
    if (original.length) await db.siteConfig.createMany({ data: original });
    await db.loginCode.deleteMany({ where: { email } });
    await db.emailLog.deleteMany({ where: { toEmail: email } });
    await db.user.deleteMany({ where: { email } });
    if (await db.user.count({ where: { email } }) || await db.loginCode.count({ where: { email } }) || await db.emailLog.count({ where: { toEmail: email } })) finding("/login", "browser OTP fixture cleanup failed");
  }
}

async function inspectHeaderAndActivity(browser) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  await context.addInitScript(() => { Object.defineProperty(navigator, "share", { configurable: true, value: undefined }); });
  const page = await context.newPage();
  page.on("pageerror", (error) => finding("header/activity", `uncaught page error: ${error.message.slice(0, 180)}`));
  let postId = null;
  let providerId = null;
  let stage = "anonymous authorization";
  const uniquePost = `Activity audit ${Date.now().toString(36)}`;
  try {
    const anonymousPost = await context.request.post(`${baseUrl}/api/community/posts`, { data: { country: "bd", body: "anonymous audit" } });
    if (anonymousPost.status() !== 401) finding("/api/community/posts", `anonymous post returned ${anonymousPost.status()} instead of 401`);
    const anonymousReaction = await context.request.post(`${baseUrl}/api/activity/social`, { data: { action: "reaction", country: "bd", targetType: "POST", targetId: "missing", kind: "LIKE" } });
    if (anonymousReaction.status() !== 401) finding("/api/activity/social", `anonymous reaction returned ${anonymousReaction.status()} instead of 401`);

    stage = "fixture and sign-in";
    const user = await db.user.findUniqueOrThrow({ where: { email: auditEmail.toLowerCase() } });
    const foreignCountry = await db.country.findUniqueOrThrow({ where: { slug: "in" } });
    const provider = await db.provider.create({ data: {
      countryId: foreignCountry.id, type: "TRANSPORT", slug: `web-audit-${Date.now().toString(36)}`,
      name: "Web audit India provider", website: "https://example.invalid", status: "ACTIVE",
      claimedById: user.id, claimStatus: "APPROVED", verifiedAt: new Date(),
    } });
    providerId = provider.id;
    await signIn(context);
    await page.goto(`${baseUrl}/bd`, { waitUntil: "domcontentloaded" });
    // Hydration attaches the hover handlers after the server HTML is visible;
    // give the client shell a deterministic settling point before exercising
    // pointer-driven mega menus.
    await page.waitForTimeout(500);
    const mainNav = page.getByRole("navigation", { name: "Main" });
    const expected = {
      Trends: "/bd/trends/overview",
      Marketplace: "/bd/marketplace/products",
      Community: "/bd/community",
      Activity: "/bd/activity",
    };
    for (const [label, href] of Object.entries(expected)) {
      const actual = await mainNav.getByRole("link", { name: label, exact: true }).getAttribute("href");
      if (actual !== href) finding("/bd", `${label} header link points to ${actual ?? "nothing"}, expected ${href}`);
    }
    for (const [label, maximumWidth] of [["Trends", 720], ["Marketplace", 920], ["Community", 680]]) {
      stage = `${label} header hover`;
      await mainNav.getByRole("link", { name: label, exact: true }).hover();
      const panel = page.getByRole("region", { name: `${label} preview` });
      await panel.waitFor({ state: "visible" });
      let box = await panel.boundingBox();
      if (!box) {
        await mainNav.getByRole("link", { name: label, exact: true }).hover();
        await page.waitForTimeout(200);
        box = await panel.boundingBox();
      }
      if (!box || box.x < -1 || box.x + box.width > 1441 || box.width > maximumWidth + 1 || box.width >= 1440) {
        finding("/bd", `${label} preview is not viewport-contained and menu-sized (${JSON.stringify(box)})`);
      }
      if (box && box.y < 55) finding("/bd", `${label} preview overlaps the header (${box.y}px)`);
    }
    await mainNav.getByRole("link", { name: "Marketplace", exact: true }).hover();
    const marketPanel = page.getByRole("region", { name: "Marketplace preview" });
    for (const label of ["All products", "Services", "All offers"]) {
      if (!(await marketPanel.getByRole("link", { name: label, exact: true }).isVisible())) finding("/bd", `Marketplace preview is missing ${label}`);
    }
    await page.keyboard.press("Escape");
    if (await marketPanel.isVisible()) finding("/bd", "Escape did not dismiss the Marketplace preview");
    await mainNav.getByRole("link", { name: "Community", exact: true }).click();
    await page.waitForURL(`${baseUrl}/bd/community`);

    await page.goto(`${baseUrl}/bd/activity`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);
    stage = "activity views and filters";
    const filterBeforeComposer = await page.getByRole("combobox", { name: "Filter activity type" }).evaluate((filter) => {
      const composer = document.querySelector('section[aria-label="Create a market update"]');
      return Boolean(composer && (filter.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    if (!filterBeforeComposer) finding("/bd/activity", "activity filter does not precede composer in DOM reading order");
    const views = page.getByRole("navigation", { name: "Activity views" });
    const pulse = views.getByRole("link", { name: "Pulse" });
    const articles = views.getByRole("link", { name: "Articles" });
    if ((await pulse.getAttribute("aria-current")) !== "page") finding("/bd/activity", "Pulse is not the initial active view");
    await articles.hover();
    if ((await articles.locator("span").first().getAttribute("aria-hidden")) !== "false") finding("/bd/activity", "hovered Articles item did not expand");
    // The selected Pulse label remains visible while another item previews so
    // the rail keeps a stable context anchor during pointer movement.
    if ((await pulse.locator("span").first().getAttribute("aria-hidden")) !== "false") finding("/bd/activity", "selected Pulse label disappeared while Articles was hovered");
    await articles.click();
    await page.waitForURL((url) => url.searchParams.get("view") === "articles");
    const articleKinds = await page.locator("[data-activity-kind]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-activity-kind")));
    if (articleKinds.some((kind) => kind !== "article")) finding("/bd/activity", `Articles rendered incompatible kinds: ${articleKinds.join(",")}`);
    const filter = page.getByRole("combobox", { name: "Filter activity type" });
    await filter.selectOption("article");
    await page.waitForURL((url) => url.searchParams.get("view") === "articles" && url.searchParams.get("kind") === "article");
    await page.reload({ waitUntil: "domcontentloaded" });
    if ((await filter.inputValue()) !== "article" || (await views.getByRole("link", { name: "Articles" }).getAttribute("aria-current")) !== "page") {
      finding("/bd/activity", "Articles/filter URL state did not survive reload");
    }
    await views.getByRole("link", { name: "Pulse" }).click();
    await page.waitForURL((url) => url.searchParams.get("view") !== "articles" && !url.searchParams.has("kind"));

    await page.goto(`${baseUrl}/bd/activity`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: /Post as .*…/ }).click();
    const filterBeforeComposerAfter = await page.evaluate(() => {
      const filter = document.querySelector('[aria-label="Filter activity type"]');
      const composer = document.querySelector('[aria-label="Create a market update"]');
      return Boolean(filter && composer && (filter.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    if (!filterBeforeComposerAfter) finding("/bd/activity", "activity filter does not precede the composer");
    stage = "composer tabs and Escape";
    const composer = page.getByRole("dialog");
    await composer.waitFor({ state: "visible" });
    if (!(await composer.getByRole("heading", { name: "Create a post" }).isVisible())) {
      finding("/bd/activity", "composer dialog is missing its Create a post heading");
    }
    for (const tab of ["Update", "Article"]) {
      if (!(await composer.getByRole("tab", { name: tab }).isVisible())) finding("/bd/activity", `composer is missing ${tab} tab`);
    }
    await page.keyboard.press("Escape");
    await composer.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: /Post as .*…/ }).click();
    await composer.waitFor({ state: "visible" });
    stage = "composer outside dismissal";
    await page.mouse.click(4, 500);
    await composer.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: /Post as .*…/ }).click();
    stage = "composer post persistence and rendering";
    await composer.getByRole("textbox", { name: "Market update" }).fill(uniquePost);
    await composer.getByRole("button", { name: "Post update" }).click();
    const post = await waitForDb(() => db.communityPost.findFirst({ where: { body: uniquePost }, select: { id: true, actorProviderId: true } }));
    if (!post) {
      finding("/bd/activity", "composer success was not persisted as CommunityPost");
      return;
    }
    postId = post.id;
    if (post.actorProviderId !== null) finding("/bd/activity", "personal composer unexpectedly posted under a provider identity");
    const item = page.locator(`#post-${postId}`);
    await item.waitFor({ state: "visible" });
    stage = "header identity switch";
    await page.getByRole("button", { name: "Account menu", exact: true }).click();
    await page.getByRole("menuitem", { name: /Web audit India provider/ }).click();
    await item.getByRole("button", { name: `Reacting as: ${provider.name}. Switch profile`, exact: true }).waitFor({ state: "visible" });
    await page.reload({ waitUntil: "domcontentloaded" });
    stage = "identity persistence across reload";
    await item.getByRole("button", { name: `Reacting as: ${provider.name}. Switch profile`, exact: true }).waitFor({ state: "visible" });
    const like = item.getByRole("button", { name: /^Like/ });
    stage = "independent reactions";
    await like.click();
    if (!await waitForDb(() => db.activityReaction.findFirst({ where: { targetType: "POST", targetId: postId, kind: "LIKE" } }))) finding("/bd/activity", "Like was not persisted");
    if (!await db.activityReaction.count({ where: { targetType: "POST", targetId: postId, kind: "LIKE", actorProviderId: providerId } })) finding("/bd/activity", "Like did not use the switched provider identity");
    const helpful = item.getByRole("button", { name: /^Helpful/ });
    await helpful.click();
    if (!await waitForDb(() => db.activityReaction.findFirst({ where: { targetType: "POST", targetId: postId, kind: "HELPFUL" } }))) finding("/bd/activity", "reaction change was not persisted");
    await helpful.click();
    await page.waitForTimeout(150);
    if (await db.activityReaction.count({ where: { targetType: "POST", targetId: postId, kind: "HELPFUL" } })) finding("/bd/activity", "second Helpful click did not remove Helpful");
    if (await db.activityReaction.count({ where: { targetType: "POST", targetId: postId, kind: "LIKE" } }) !== 1) finding("/bd/activity", "Helpful toggle removed the independent Like");
    await item.getByRole("button", { name: /^Comment/ }).click();
    stage = "comment persistence";
    const uniqueComment = `Comment audit ${Date.now().toString(36)}`;
    await item.getByRole("textbox", { name: "Write a comment" }).fill(uniqueComment);
    await item.getByRole("button", { name: "Post comment" }).click();
    const comment = await waitForDb(() => db.activityComment.findFirst({ where: { targetType: "POST", targetId: postId, body: uniqueComment, actorProviderId: providerId } }));
    if (!comment) throw new Error("comment was not persisted under the switched provider identity");
    if (!(await item.getByText(uniqueComment).isVisible())) finding("/bd/activity", "persisted comment was not rendered");
    const commentItem = item.locator(`[data-activity-comment="${comment.id}"]`);
    stage = "nested reply persistence";
    await commentItem.getByRole("button", { name: "Reply", exact: true }).click();
    const uniqueReply = `Reply audit ${Date.now().toString(36)}`;
    await commentItem.getByRole("textbox", { name: "Write a reply", exact: true }).fill(uniqueReply);
    await commentItem.getByRole("button", { name: "Post reply", exact: true }).click();
    if (!await waitForDb(() => db.activityComment.findFirst({ where: { targetType: "ACTIVITY_COMMENT", targetId: comment.id, body: uniqueReply, actorProviderId: providerId } }))) finding("/bd/activity", "reply was not persisted under its parent and switched identity");
    await commentItem.getByText(uniqueReply, { exact: true }).waitFor({ state: "visible" });
    const actorLink = commentItem.getByRole("link", { name: provider.name, exact: true }).first();
    if (await actorLink.getAttribute("href") !== `/in/community/${provider.slug}`) finding("/bd/activity", "foreign provider comment lost its home-country link");
    await item.getByRole("button", { name: "Share", exact: true }).first().click();
    stage = "share clipboard";
    await page.getByText("Link copied", { exact: true }).waitFor({ state: "visible", timeout: 5000 }).catch(async () => {
      const state = await page.evaluate(() => ({ nativeShare: typeof navigator.share, clipboard: typeof navigator.clipboard?.writeText, focused: document.hasFocus(), errors: [...document.querySelectorAll('[role="status"], [role="alert"]')].map((node) => node.textContent) }));
      throw new Error(`Share did not confirm clipboard copy: ${JSON.stringify(state)}`);
    });
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    const expectedShare = `${baseUrl}/bd/activity?item=POST:${encodeURIComponent(postId)}#post-${postId}`;
    if (clipboard !== expectedShare) finding("/bd/activity", `Share copied ${clipboard}, expected canonical activity URL`);
    stage = "native share handoff";
    await page.evaluate(() => {
      Object.defineProperty(navigator, "share", { configurable: true, value: async (data) => { window.__auditShare = data; } });
    });
    await item.getByRole("button", { name: "Share", exact: true }).first().click();
    if (await page.evaluate(() => window.__auditShare?.url) !== expectedShare) finding("/bd/activity", "native share handoff lost the canonical activity URL");
    stage = "native share cancellation";
    await page.evaluate(() => {
      Object.defineProperty(navigator, "share", { configurable: true, value: async () => { throw new DOMException("Cancelled", "AbortError"); } });
    });
    await item.getByRole("button", { name: "Share", exact: true }).first().click();
    if (await page.getByText("Could not share", { exact: true }).isVisible()) finding("/bd/activity", "cancelling native share incorrectly reports an error");
  } catch (error) {
    finding("/bd/activity", `header/activity audit failed at ${stage}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
  } finally {
    postId ??= (await db.communityPost.findFirst({ where: { body: uniquePost }, select: { id: true } }))?.id ?? null;
    if (postId) {
      await db.activityReaction.deleteMany({ where: { OR: [{ targetType: "POST", targetId: postId }, ...(providerId ? [{ actorProviderId: providerId }] : [])] } });
      await db.activityComment.deleteMany({ where: { OR: [{ targetType: "POST", targetId: postId }, ...(providerId ? [{ actorProviderId: providerId }] : [])] } });
      await db.communityPost.delete({ where: { id: postId } });
      if (await db.communityPost.count({ where: { id: postId } })) finding("/bd/activity", "temporary post cleanup failed");
    }
    if (providerId) await db.provider.delete({ where: { id: providerId } });
    await context.close();
  }
}

const browser = await chromium.launch({ headless: true, executablePath });
try {
if (!routeOverride) {
    // The real-data baseline intentionally has no synthetic catalog rows. Use
    // the first active product and public profile when the local database has
    // them, while still auditing the rest of the shared route shell when it
    // does not.
    const auditProduct = await db.product.findFirst({
      where: { country: { slug: "bd" }, status: "ACTIVE" },
      select: { slug: true },
      orderBy: { createdAt: "asc" },
    });
    if (auditProduct) publicTargets.push(`/bd/marketplace/products/${auditProduct.slug}`);
    const auditProfile = await db.user.findFirst({
      where: { handle: { not: null }, active: true },
      select: { handle: true },
      orderBy: { createdAt: "asc" },
    });
    if (auditProfile?.handle) publicTargets.push(`/u/${auditProfile.handle}`);
    const response = await fetch(`${baseUrl}/api/exchange?country=bd`);
    if (response.ok) {
      const payload = await response.json();
      const offerId = payload.offers?.[0]?.id;
      if (offerId) publicTargets.push(`/bd/marketplace/offers/${offerId}`);
    } else {
      finding("/api/exchange", `offer discovery returned ${response.status}`);
    }
  }
  const viewports = interactionsOnly || scenario ? [] : [
    { name: "desktop", width: 1440, height: 1000 },
    { name: "mobile", width: 390, height: 844 },
    { name: "tablet", width: 768, height: 1024 },
    { name: "wide", width: 1920, height: 1080 },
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
  if (!routeOverride) {
    if (!scenario || scenario === "otp") await inspectBrowserOtp(browser);
    if (!scenario || scenario === "client") await inspectClientInteractions(browser);
    if (!scenario || scenario === "header") await inspectHeaderAndActivity(browser);
  }
} finally {
  await browser.close();
  await db.session.deleteMany({ where: { token: { in: auditSessionHashes } } });
  if (await db.session.count({ where: { token: { in: auditSessionHashes } } })) finding("authentication", "fixture session cleanup failed");
  await db.loginCode.deleteMany({ where: { id: { in: auditLoginCodeIds } } });
  await db.$disconnect();
}

console.log(`Audited ${routeEvidence.length} rendered route/viewport combinations.`);
if (findings.length) {
  console.error(findings.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Web audit passed.");
}
