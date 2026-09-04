import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "dotenv";
import { requireLocalPostgresUrl } from "../src/lib/database-url.mjs";

const workspace = process.cwd();
config({ path: resolve(workspace, ".env.local") });
process.env.DATABASE_URL = requireLocalPostgresUrl();

process.env.PORT ||= "3012";
process.env.HOSTNAME ||= "0.0.0.0";

const server = resolve(workspace, ".next", "standalone", "server.js");
if (!existsSync(server)) {
  throw new Error("Production server is missing; run npm run build first.");
}

await import(pathToFileURL(server).href);

if (process.env.INTERNAL_SCHEDULER_ENABLED?.toLowerCase() === "true") {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret === "replace-with-a-long-random-secret") {
    throw new Error("INTERNAL_SCHEDULER_ENABLED requires a non-placeholder CRON_SECRET");
  }
  const intervalMinutes = Math.max(1, Number(process.env.INTERNAL_SCHEDULER_INTERVAL_MINUTES ?? 5) || 5);
  const endpoint = `http://127.0.0.1:${process.env.PORT}/api/cron/sync`;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const response = await fetch(endpoint, { headers: { "x-cron-secret": secret }, signal: AbortSignal.timeout(15 * 60_000) });
      const summary = await response.json().catch(() => ({}));
      if (!response.ok) console.error(`Scheduled sync failed: HTTP ${response.status}`);
      else console.log(`Scheduled sync: checked=${summary.checked ?? 0} due=${summary.due ?? 0} processed=${summary.processed ?? 0}`);
    } catch (error) {
      console.error(`Scheduled sync failed: ${error instanceof Error ? error.message : "unknown error"}`);
    } finally { running = false; }
  };
  setTimeout(() => void tick(), 15_000);
  setInterval(() => void tick(), intervalMinutes * 60_000);
  console.log(`Internal scheduler enabled (${intervalMinutes} minute check interval)`);
}
