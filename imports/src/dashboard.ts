import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { hostname } from "node:os";
import { config } from "dotenv";
import { readFile } from "node:fs/promises";
import { resolve, basename } from "node:path";
import { db } from "./db";
import { enqueueImportJob } from "./dashboard-queue";

config({ path: process.env.IMPORT_ENV_FILE ?? (process.cwd().endsWith("imports") ? resolve(process.cwd(), "..", ".env.local") : ".env.local"), override: true });
const workerId = process.env.IMPORT_WORKER_ID?.trim() || `${hostname()}:unstarted`;
const port = Number(process.env.IMPORT_DASHBOARD_PORT ?? 3013) || 3013;
const dashboardHost = process.env.IMPORT_DASHBOARD_HOST?.trim() || "127.0.0.1";
const user = process.env.IMPORT_DASHBOARD_USER?.trim() || "admin";
const password = process.env.IMPORT_DASHBOARD_PASSWORD ?? "";
if (!["127.0.0.1", "::1", "localhost"].includes(dashboardHost.toLowerCase()) && password.length < 20) throw new Error("A non-loopback importer dashboard requires a password of at least 20 characters and an HTTPS/private-network proxy");

function escapeHtml(value: unknown): string { return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] ?? char)); }
function authorized(request: IncomingMessage): boolean { if (!password) return false; const header = request.headers.authorization ?? ""; if (!header.startsWith("Basic ")) return false; try { const supplied = Buffer.from(Buffer.from(header.slice(6), "base64").toString(), "utf8"); const expected = Buffer.from(`${user}:${password}`, "utf8"); return supplied.length === expected.length && timingSafeEqual(supplied, expected); } catch { return false; } }
function json(response: ServerResponse, status: number, value: unknown) { response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); response.end(JSON.stringify(value)); }
async function body(request: IncomingMessage): Promise<Record<string, string>> { const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.from(chunk)); const parsed = new URLSearchParams(Buffer.concat(chunks).toString("utf8")); return Object.fromEntries(parsed.entries()); }

async function state() {
  const worker = await db.importWorker.findUnique({ where: { id: workerId } });
  const jobs = await db.importJob.findMany({ where: { OR: [{ lockedBy: workerId }, { assignedWorkerId: workerId }], status: { in: ["QUEUED", "RUNNING", "FAILED"] } }, orderBy: { updatedAt: "desc" }, take: 50, include: { shop: { select: { name: true, key: true } } } });
  return { worker, jobs: jobs.map((job) => ({ id: job.id, shop: job.shop.name, shopKey: job.shop.key, operation: job.operation, status: job.status, attempts: job.attempts, error: job.error, scheduledFor: job.scheduledFor })) };
}

async function requestHandler(request: IncomingMessage, response: ServerResponse) {
  if (request.url === "/health") return json(response, 200, { ok: true, workerId });
  if (!authorized(request)) { response.writeHead(401, { "www-authenticate": 'Basic realm="PriceLens importer"' }); return response.end("Authentication required"); }
  if (request.method === "GET" && request.url === "/api/state") return json(response, 200, await state());
  if (request.method === "GET" && request.url?.startsWith("/proof/")) {
    const id = decodeURIComponent(request.url.slice("/proof/".length)).replace(/[^a-zA-Z0-9_-]/g, "");
    const proof = await db.priceChangeLog.findFirst({ where: { id, screenshotWorkerId: workerId, screenshotPath: { not: null } }, select: { screenshotPath: true, screenshotMimeType: true, screenshotSha256: true } });
    if (!proof?.screenshotPath || basename(proof.screenshotPath) !== proof.screenshotPath) return json(response, 404, { error: "Proof not found" });
    const bytes = await readFile(resolve(process.env.IMPORT_PROOF_DIR?.trim() || resolve(process.cwd(), ".proofs"), proof.screenshotPath));
    response.writeHead(200, { "content-type": proof.screenshotMimeType ?? "image/jpeg", "cache-control": "private, max-age=300", ...(proof.screenshotSha256 ? { etag: `"${proof.screenshotSha256}"` } : {}) });
    return response.end(bytes);
  }
  if (request.method === "POST" && request.url === "/enqueue") {
    const origin = request.headers.origin; const host = request.headers.host;
    if (origin && !origin.endsWith(`://${host}`)) return json(response, 403, { error: "Origin mismatch" });
    const values = await body(request); const operation = values.operation === "CATALOG_DISCOVERY" ? "CATALOG_DISCOVERY" : values.operation === "FX_REFRESH" ? "FX_REFRESH" : values.operation === "PRICE_REFRESH" ? "PRICE_REFRESH" : null;
    if (!operation || !values.shopId) return json(response, 400, { error: "shopId and a supported operation are required" });
    const result = await enqueueImportJob({ shopId: values.shopId, operation, trigger: "MANUAL" });
    return json(response, 202, { ok: true, jobId: result.job.id });
  }
  if (request.method === "GET") {
    const current = await state();
    const rows = current.jobs.map((job) => `<tr><td>${escapeHtml(job.shop)}</td><td>${escapeHtml(job.operation)}</td><td>${escapeHtml(job.status)}</td><td>${escapeHtml(job.attempts)}</td><td>${escapeHtml(job.error ?? "")}</td></tr>`).join("");
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return response.end(`<!doctype html><meta charset="utf-8"><title>PriceLens importer</title><h1>Importer ${escapeHtml(workerId)}</h1><p>Status: ${escapeHtml(current.worker?.status ?? "unregistered")} · heartbeat: ${escapeHtml(current.worker?.lastHeartbeatAt ?? "—")}</p><form method="post" action="/enqueue"><label>Shop ID <input name="shopId" required></label><label>Operation <select name="operation"><option>PRICE_REFRESH</option><option>CATALOG_DISCOVERY</option><option>FX_REFRESH</option></select></label><button>Queue</button></form><table><thead><tr><th>Shop</th><th>Operation</th><th>Status</th><th>Attempts</th><th>Error</th></tr></thead><tbody>${rows}</tbody></table>`);
  }
  response.writeHead(404); response.end("Not found");
}

createServer((request, response) => { void requestHandler(request, response).catch((error) => json(response, 500, { error: error instanceof Error ? error.message : "Dashboard error" })); }).listen(port, dashboardHost, () => console.log(`PriceLens importer dashboard listening on ${dashboardHost}:${port}`));
