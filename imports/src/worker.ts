import { hostname } from "node:os";
import { resolve } from "node:path";
import { config } from "dotenv";
import { requireImporterPostgresUrl } from "./database-url";

const envFile = process.env.IMPORT_ENV_FILE ?? (process.cwd().endsWith("imports") ? resolve(process.cwd(), "..", ".env.local") : resolve(process.cwd(), ".env.local"));
config({ path: envFile, override: true });
process.env.DATABASE_URL = requireImporterPostgresUrl();
process.env.IMPORT_WORKER_CHILD = "1";

const workerId = process.env.IMPORT_WORKER_ID?.trim() || `${hostname()}:${process.pid}`;
process.env.IMPORT_WORKER_ID = workerId;
const workerVersion = process.env.IMPORT_WORKER_VERSION?.trim() || "imports-dev";
const concurrency = Math.max(1, Math.min(8, Number(process.env.IMPORT_WORKER_CONCURRENCY ?? 1) || 1));
const pollMs = Math.max(500, Number(process.env.IMPORT_WORKER_POLL_MS ?? 2_000) || 2_000);
const supportedCapabilities = ["PRICE_REFRESH", "CATALOG_DISCOVERY", "FX_REFRESH", "PARTNER_PRICE_PUSH", "PREVIEW", "IMAGE_AUDIT", "ARTICLE_HARVEST", "PRICE_PROOF"] as const;
const requestedCapabilities = (process.env.IMPORT_WORKER_CAPABILITIES ?? supportedCapabilities.join(","))
  .split(",")
  .map((value) => value.trim().toUpperCase())
  .filter((value, index, values) => value && values.indexOf(value) === index);
const capabilities = requestedCapabilities.filter((value): value is typeof supportedCapabilities[number] => supportedCapabilities.includes(value as typeof supportedCapabilities[number]));
if (!capabilities.length || capabilities.length !== requestedCapabilities.length) {
  throw new Error(`IMPORT_WORKER_CAPABILITIES must contain only: ${supportedCapabilities.join(", ")}`);
}
let stopping = false;

async function main() {
  const [{ claimImportJob, maintainImportQueue, heartbeatImportJob, completeImportJob, rescheduleImportJob, failImportJob, registerWorker, heartbeatWorker, stopWorker }, { runShopSyncLocal }, { applyQueuedShopPrices }, { db }] = await Promise.all([
    import("./queue"),
    import("./sync"),
    import("./partner"),
    import("./db"),
  ]);
  await registerWorker({ id: workerId, name: process.env.IMPORT_WORKER_NAME?.trim() || workerId, hostname: hostname(), version: workerVersion, capabilities, maxConcurrency: concurrency, dashboardUrl: process.env.IMPORT_DASHBOARD_URL?.trim() || null });
  const registryHeartbeat = setInterval(() => { void heartbeatWorker(workerId).catch(() => undefined); }, 30_000);
  await maintainImportQueue();
  let maintenanceBusy = false;
  const queueMaintenance = setInterval(() => {
    if (maintenanceBusy) return;
    maintenanceBusy = true;
    void maintainImportQueue()
      .catch((error) => console.error(`Queue maintenance failed: ${error instanceof Error ? error.message : "unknown error"}`))
      .finally(() => { maintenanceBusy = false; });
  }, 60_000);
  async function slot() {
  let idleMs = pollMs;
  while (!stopping) {
    const job = await claimImportJob(workerId, capabilities).catch((error) => {
      console.error(`Queue claim failed: ${error instanceof Error ? error.message : "unknown error"}`);
      return null;
    });
    if (!job) {
      // Back off idle database traffic while keeping busy queue pickup fast.
      const jitter = Math.floor(Math.random() * Math.max(1, idleMs * 0.2));
      await new Promise((resolveWait) => setTimeout(resolveWait, idleMs + jitter));
      idleMs = Math.min(10_000, Math.max(pollMs, Math.round(idleMs * 1.7)));
      continue;
    }
    idleMs = pollMs;
    let heartbeatBusy = false;
    const heartbeat = setInterval(() => {
      if (heartbeatBusy) return;
      heartbeatBusy = true;
      void heartbeatImportJob(job.id, workerId, job.leaseToken).catch((error) => console.error(`Heartbeat failed for ${job.id}: ${error instanceof Error ? error.message : "unknown error"}`)).finally(() => { heartbeatBusy = false; });
    }, 30_000);
    try {
      if (job.operation === "PRICE_PROOF") {
        if (!job.priceChangeLogId) throw new Error("Price proof job is missing its evidence row");
        const { processPriceProofJob } = await import("./price-proof");
        const output = await processPriceProofJob(job.priceChangeLogId, { jobId: job.id, workerId, leaseToken: job.leaseToken });
        if (output.retryAt && job.attempts < job.maxAttempts) {
          await rescheduleImportJob(job, workerId, output.retryAt, output);
          console.log(`PRICE_PROOF ${job.shopId}: ${output.status}, retry scheduled`);
        } else {
          const completedStatus = output.status === "FAILED" || output.status === "ARCHIVE_PENDING" ? "FAILED" : "SUCCESS";
          await completeImportJob(job, workerId, { status: completedStatus, runId: "", output, marketChanged: false }, false);
          console.log(`PRICE_PROOF ${job.shopId}: ${output.status}`);
        }
        continue;
      }
      if (job.operation === "PREVIEW") {
        const payload = JSON.parse(job.payload ?? "{}") as { url?: string; config?: import("./scraper").ScrapeConfig };
        if (!payload.url) throw new Error("Preview job URL is missing");
        const { scrapePage } = await import("./scraper");
        const preview = await scrapePage(payload.url, payload.config ?? {});
        await completeImportJob(job, workerId, { status: "SUCCESS", runId: "", output: { ...preview, text: preview.text.slice(0, 8_000), mapSample: preview.mapSample.slice(0, 40_000), items: preview.items.slice(0, 25) } }, false);
        console.log(`PREVIEW ${job.shopId}: SUCCESS`);
        continue;
      }
      if (job.operation === "PARTNER_PRICE_PUSH") {
        const payload = JSON.parse(job.payload ?? "{}") as { userId?: string; shopKey?: string; items?: import("./partner").PricePushItem[] };
        if (!payload.userId || !payload.shopKey || !Array.isArray(payload.items)) throw new Error("Partner price job payload is invalid");
        const applied = await applyQueuedShopPrices(payload.userId, payload.shopKey, payload.items, { jobId: job.id, workerId, leaseToken: job.leaseToken });
        if (!applied.ok) throw new Error(applied.error);
        await completeImportJob(job, workerId, { status: applied.errors.length ? "PARTIAL" : "SUCCESS", runId: "", marketChanged: applied.updated + applied.created > 0 }, false);
        console.log(`PARTNER_PRICE_PUSH ${job.shopId}: ${applied.updated} updated, ${applied.created} created`);
        continue;
      }
      if (job.operation === "IMAGE_AUDIT") {
        const payload = JSON.parse(job.payload ?? "{}") as { countryId?: string; limit?: number };
        if (!payload.countryId) throw new Error("Image audit country is missing");
        const { runImageAudit } = await import("./image-audit");
        const output = await runImageAudit(payload.countryId, Number(payload.limit ?? 40), { jobId: job.id, workerId, leaseToken: job.leaseToken });
        await completeImportJob(job, workerId, { status: "SUCCESS", runId: "", output }, false);
        console.log(`IMAGE_AUDIT ${job.shopId}: ${output.checked} checked`);
        continue;
      }
      if (job.operation === "ARTICLE_HARVEST") {
        const payload = JSON.parse(job.payload ?? "{}") as { force?: boolean };
        const { runArticleHarvest } = await import("./articles");
        const output = await runArticleHarvest({ force: payload.force === true, lease: { jobId: job.id, workerId, leaseToken: job.leaseToken } });
        await completeImportJob(job, workerId, { status: output.failed ? "PARTIAL" : "SUCCESS", runId: "", output, marketChanged: false }, false);
        console.log(`ARTICLE_HARVEST ${job.shopId}: ${output.articles} articles`);
        continue;
      }
      if (job.operation === "FX_REFRESH") {
        const { refreshExchangeRates } = await import("./fx");
        const snapshot = await refreshExchangeRates({ jobId: job.id, workerId, leaseToken: job.leaseToken });
        await completeImportJob(job, workerId, { status: "SUCCESS", runId: "", output: { snapshotId: snapshot.id, observedAt: snapshot.observedAt.toISOString() } }, false);
        console.log(`FX_REFRESH: ${snapshot.id}`);
        continue;
      }
      const operation = job.operation === "CATALOG_DISCOVERY" ? "CATALOG_DISCOVERY" : "PRICE_REFRESH";
      const trigger = job.trigger === "SCHEDULED" ? "SCHEDULED" : "MANUAL";
      const result = await runShopSyncLocal(job.shopId, trigger, operation, { jobId: job.id, workerId, leaseToken: job.leaseToken });
      // A PARTIAL run is a successful bounded sync with per-item failures;
      // completed prices and provenance are already committed and must not be
      // replayed as a whole job. Only a FAILED run enters exponential retry.
      if (result.status === "FAILED") throw new Error(result.message || `${operation} failed`);
      const continuation = operation === "CATALOG_DISCOVERY" ? Boolean(result.catalogHasMore) : Boolean(result.priceHasMore);
      await completeImportJob(job, workerId, { ...result, marketChanged: result.published }, continuation);
      console.log(`${operation} ${job.shopId}: ${result.status} (${result.itemsFound} items)`);
    } catch (error) {
      await failImportJob(job, workerId, error).catch((leaseError) => console.error(`Could not update failed job ${job.id}: ${leaseError instanceof Error ? leaseError.message : "lease lost"}`));
      await heartbeatWorker(workerId, error instanceof Error ? error.message : "Import worker failed").catch(() => undefined);
      console.error(`${job.operation} ${job.shopId}: ${error instanceof Error ? error.message : "failed"}`);
    } finally { clearInterval(heartbeat); }
  }
  }

  const shutdown = () => { stopping = true; };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  console.log(`PriceLens import worker ${workerId} started with concurrency ${concurrency}`);
  await Promise.all(Array.from({ length: concurrency }, slot));
  clearInterval(registryHeartbeat);
  clearInterval(queueMaintenance);
  await stopWorker(workerId);
  await db.$disconnect();
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Import worker failed to start");
  process.exitCode = 1;
});
