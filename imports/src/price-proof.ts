import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Browser } from "playwright-core";
import { db } from "./db";
import { withImportLease, type ImportLease } from "./lease";
import { assertPublicUrl } from "./scraper";
import { uploadProofToDrive } from "./google-drive";

type CaptureInput = {
  url: string;
  adapterKey: string;
  expectedName: string;
  expectedPrice: number;
  locatorType?: string | null;
  itemLocator?: string | null;
};

type ArchiveResult = {
  archiveUrl?: string;
  jobId?: string;
  error?: string;
};

const PROOF_SELECTORS: Record<string, string[]> = {
  chaldal: [".product-detail-block", "article.productDetails"],
  daraz: ["#module_product_detail", "main"],
  shwapno: ["main", "[itemtype*='Product']"],
  othoba: [".product-essential", "[itemtype*='Product']", "main"],
  meena: ["app-product-details", "main"],
};

let browserPromise: Promise<Browser> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let proofTail: Promise<void> = Promise.resolve();

async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = import("playwright-core").then(({ chromium }) => chromium.launch({
      headless: true,
      executablePath: process.env.CHROMIUM_EXECUTABLE_PATH?.trim() || chromium.executablePath(),
      args: ["--disable-dev-shm-usage", "--no-sandbox"],
    }));
  }
  if (idleTimer) clearTimeout(idleTimer);
  return browserPromise;
}

function scheduleBrowserClose() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    const pending = browserPromise;
    browserPromise = null;
    idleTimer = null;
    void pending?.then((browser) => browser.close()).catch(() => undefined);
  }, 90_000);
  idleTimer.unref?.();
}

async function captureNow(input: CaptureInput): Promise<{ screenshot: Buffer; excerpt: string; finalUrl: string }> {
  const target = await assertPublicUrl(input.url);
  const browser = await getBrowser();
  const context = await browser.newContext({
    locale: "en-BD",
    timezoneId: "Asia/Dhaka",
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1,
  });
  const checkedHosts = new Map<string, boolean>();
  try {
    await context.route("**/*", async (route) => {
      const request = route.request();
      if (["media", "font"].includes(request.resourceType())) return route.abort();
      let url: URL;
      try { url = new URL(request.url()); } catch { return route.abort(); }
      if (!/^https?:$/.test(url.protocol)) return route.abort();
      if (/google-analytics|doubleclick|facebook|clarity|hotjar|crisp\.chat/i.test(url.hostname)) return route.abort();
      let allowed = checkedHosts.get(url.hostname);
      if (allowed === undefined) {
        try {
          await assertPublicUrl(url.toString());
          allowed = true;
        } catch {
          allowed = false;
        }
        checkedHosts.set(url.hostname, allowed);
      }
      return allowed ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    const response = await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForTimeout(2_000);
    const bodyText = (await page.locator("body").innerText({ timeout: 5_000 })).replace(/\s+/g, " ").trim();
    if (response?.status() === 403 || /captcha|access denied|checking your browser|just a moment/i.test(bodyText.slice(0, 2_000))) {
      throw new Error(`Proof page challenged${response ? ` (HTTP ${response.status()})` : ""}`);
    }
    const significantName = input.expectedName.toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).find((word) => word.length >= 4);
    if (significantName && !bodyText.toLowerCase().includes(significantName)) {
      throw new Error("Proof page did not contain the expected product identity");
    }
    const structuredPrice = await page.locator("[itemprop=price]").first().getAttribute("content").catch(() => null);
    if (structuredPrice && Math.abs(Number(structuredPrice) - input.expectedPrice) > 0.009) {
      throw new Error(`Proof page price ${structuredPrice} did not match harvested price ${input.expectedPrice}`);
    }

    const selectors = PROOF_SELECTORS[input.adapterKey] ?? ["[itemtype*='Product']", "main"];
    let proof = page.locator("body");
    let located = false;
    if (input.locatorType === "CSS" && input.itemLocator) {
      proof = page.locator(input.itemLocator).first();
      located = true;
    }
    if (input.locatorType === "TEXT" && input.itemLocator) {
      const textNode = page.getByText(input.itemLocator, { exact: false }).first();
      const card = textNode.locator("xpath=ancestor::*[self::article or self::li or contains(concat(' ', normalize-space(@class), ' '), ' product ') or contains(@class, 'product-card') or contains(@class, 'product-box')][1]");
      proof = await card.count().catch(() => 0) ? card : textNode.locator("xpath=..");
      located = true;
    }
    for (const selector of located ? [] : selectors) {
      const candidate = page.locator(selector).first();
      if (await candidate.count().catch(() => 0)) {
        proof = candidate;
        break;
      }
    }
    const screenshot = await proof.screenshot({ type: "jpeg", quality: 62, animations: "disabled", timeout: 20_000 });
    if (screenshot.byteLength > 1_500_000) throw new Error("Proof screenshot exceeded the 1.5 MB storage limit");
    const excerpt = (await proof.innerText().catch(() => bodyText)).replace(/\s+/g, " ").trim().slice(0, 4_000);
    return { screenshot: Buffer.from(screenshot), excerpt, finalUrl: page.url() };
  } finally {
    await context.close().catch(() => undefined);
    scheduleBrowserClose();
  }
}

export function capturePriceProof(input: CaptureInput): Promise<{ screenshot: Buffer; excerpt: string; finalUrl: string }> {
  const result = proofTail.then(() => captureNow(input));
  proofTail = result.then(() => undefined, () => undefined);
  return result;
}

function waybackAuthHeader(): string | null {
  const access = process.env.WAYBACK_ACCESS_KEY?.trim();
  const secret = process.env.WAYBACK_SECRET_KEY?.trim();
  return access && secret ? `LOW ${access}:${secret}` : null;
}

async function pollWayback(jobId: string): Promise<ArchiveResult> {
  const authorization = waybackAuthHeader();
  if (!authorization) return { jobId, error: "Wayback credentials are required to poll this archive job" };
  const response = await fetch(`https://web.archive.org/save/status/${encodeURIComponent(jobId)}`, {
    headers: { authorization, accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) return { jobId, error: `Wayback status returned HTTP ${response.status}` };
  if (payload.status === "success" && payload.timestamp && payload.original_url) {
    return { jobId, archiveUrl: `https://web.archive.org/web/${payload.timestamp}/${payload.original_url}` };
  }
  if (payload.status === "error") return { jobId, error: String(payload.message ?? "Wayback archive failed") };
  return { jobId };
}

async function submitWayback(url: string): Promise<ArchiveResult> {
  const authorization = waybackAuthHeader();
  if (!authorization) return { error: "Wayback Save Page Now credentials are not configured" };
  const body = new URLSearchParams({
    url,
    capture_all: "1",
    capture_screenshot: "1",
  });
  const response = await fetch("https://web.archive.org/save", {
    method: "POST",
    headers: { authorization, accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) return { error: `Wayback submission returned HTTP ${response.status}` };
  const jobId = typeof payload.job_id === "string" ? payload.job_id : undefined;
  const timestamp = typeof payload.timestamp === "string" ? payload.timestamp : undefined;
  const originalUrl = typeof payload.original_url === "string" ? payload.original_url : url;
  if (timestamp) return { jobId, archiveUrl: `https://web.archive.org/web/${timestamp}/${originalUrl}` };
  return jobId ? { jobId } : { error: "Wayback submission returned no archive reference" };
}

export type PriceProofOutcome = {
  priceChangeLogId: string;
  status: "ARCHIVED" | "CAPTURED" | "ARCHIVE_PENDING" | "FAILED";
  retryAt: Date | null;
  archived: boolean;
  captured: boolean;
  driveUploaded: boolean;
};

/**
 * Process exactly one proof under the durable ImportJob lease. Network and
 * browser work stays outside database transactions, while every proof-state
 * mutation is fenced against an expired worker lease.
 */
export async function processPriceProofJob(priceChangeLogId: string, lease: ImportLease): Promise<PriceProofOutcome> {
  const row = await withImportLease(lease, async (tx) => {
    const proof = await tx.priceChangeLog.findUnique({
      where: { id: priceChangeLogId },
      include: { listing: { include: { product: true, shop: true } } },
    });
    if (!proof) throw new Error("Price proof row was deleted");
    if (proof.proofStatus !== "ARCHIVED" && proof.proofStatus !== "CAPTURED") {
      await tx.priceChangeLog.update({ where: { id: proof.id }, data: { proofStatus: "PROCESSING" } });
    }
    return proof;
  });

  if (row.proofStatus === "ARCHIVED" || row.proofStatus === "CAPTURED") {
    return {
      priceChangeLogId: row.id,
      status: row.proofStatus,
      retryAt: null,
      archived: row.proofStatus === "ARCHIVED",
      captured: row.proofStatus === "CAPTURED",
      driveUploaded: Boolean(row.driveFileId),
    };
  }

  // Wayback is the preferred independent proof and is submitted first. A
  // local browser capture is used only when external archival is unavailable.
  let archive: ArchiveResult;
  try {
    const verifiedUrl = await assertPublicUrl(row.productUrl);
    archive = row.archiveJobId ? await pollWayback(row.archiveJobId) : await submitWayback(verifiedUrl.toString());
  } catch (error) {
    archive = { error: error instanceof Error ? error.message : "Wayback request failed" };
  }
  let screenshotPath = row.screenshotPath;
  let screenshotHash = row.screenshotSha256;
  let excerpt = row.evidenceExcerpt;
  let screenshotError: string | null = null;
  let driveError: string | null = null;
  let driveFileId = row.driveFileId;
  let driveWebViewLink = row.driveWebViewLink;
  let driveUploaded = false;
  const pending = Boolean(archive.jobId && !archive.archiveUrl && !archive.error);

  if (!archive.archiveUrl && !pending && !screenshotPath) {
    try {
      // Check the lease again immediately before acquiring the expensive
      // browser capability. The final write is fenced independently below.
      await withImportLease(lease, async () => undefined);
      const proof = await capturePriceProof({
        url: row.productUrl,
        adapterKey: row.listing.shop.adapterKey,
        expectedName: row.listing.shopProductName || row.listing.product.name,
        expectedPrice: row.newPrice,
        locatorType: row.locatorType,
        itemLocator: row.itemLocator,
      });
      const proofDirectory = resolve(process.env.IMPORT_PROOF_DIR?.trim() || resolve(process.cwd(), ".proofs"));
      await mkdir(proofDirectory, { recursive: true });
      screenshotPath = `${row.id}.jpg`;
      const targetPath = resolve(proofDirectory, screenshotPath);
      let persistedBytes = proof.screenshot;
      await writeFile(targetPath, proof.screenshot, { flag: "wx" }).catch(async (error: NodeJS.ErrnoException) => {
        if (error.code !== "EEXIST") throw error;
        persistedBytes = await readFile(targetPath);
      });
      screenshotHash = createHash("sha256").update(persistedBytes).digest("hex");
      excerpt = proof.excerpt || excerpt;
    } catch (error) {
      screenshotError = error instanceof Error ? error.message : "Screenshot capture failed";
    }
  }

  // Drive is an optional worker-side mirror. It never replaces Wayback or the
  // local proof and is attempted only when a local capture exists.
  if (!archive.archiveUrl && screenshotPath && !driveFileId) {
    try {
      const proofDirectory = resolve(process.env.IMPORT_PROOF_DIR?.trim() || resolve(process.cwd(), ".proofs"));
      const bytes = await readFile(resolve(proofDirectory, screenshotPath));
      const uploaded = await uploadProofToDrive({ name: `pricelens-${row.id}.jpg`, bytes, mimeType: "image/jpeg" });
      if (uploaded) {
        driveFileId = uploaded.id;
        driveWebViewLink = uploaded.webViewLink;
        driveUploaded = true;
      }
    } catch (error) {
      driveError = error instanceof Error ? error.message : "Google Drive upload failed";
    }
  }

  const archiveUrl = archive.archiveUrl;
  const proofStatus: PriceProofOutcome["status"] = archiveUrl
    ? "ARCHIVED"
    : pending
      ? "ARCHIVE_PENDING"
      : screenshotPath
        ? "CAPTURED"
        : "FAILED";
  const archiveAttempts = row.archiveAttempts + 1;
  const retryMinutes = Math.min(24 * 60, 5 * 2 ** Math.min(8, archiveAttempts - 1));
  const retryAt = proofStatus === "ARCHIVE_PENDING" || proofStatus === "FAILED"
    ? new Date(Date.now() + retryMinutes * 60_000)
    : null;

  await withImportLease(lease, (tx) => tx.priceChangeLog.update({
    where: { id: row.id },
    data: {
      evidenceExcerpt: excerpt,
      evidenceSha256: excerpt ? createHash("sha256").update(excerpt).digest("hex") : row.evidenceSha256,
      screenshot: null,
      screenshotPath,
      screenshotWorkerId: screenshotPath ? lease.workerId : row.screenshotWorkerId,
      screenshotMimeType: screenshotPath ? "image/jpeg" : null,
      screenshotSha256: screenshotHash,
      proofStatus,
      archiveJobId: archive.jobId ?? row.archiveJobId,
      archiveUrl,
      archiveError: [archive.error, screenshotError].filter(Boolean).join("; ").slice(0, 2_000) || null,
      driveFileId,
      driveWebViewLink,
      driveUploadedAt: driveFileId && !row.driveFileId ? new Date() : undefined,
      driveError: driveError?.slice(0, 2_000) ?? row.driveError,
      archiveAttempts,
      archiveLastAttemptAt: new Date(),
      archiveNextAttemptAt: retryAt,
      archivedAt: archiveUrl ? new Date() : null,
    },
  }));

  return {
    priceChangeLogId: row.id,
    status: proofStatus,
    retryAt,
    archived: proofStatus === "ARCHIVED",
    captured: proofStatus === "CAPTURED",
    driveUploaded,
  };
}
