import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "dotenv";
import { requireLocalPostgresUrl } from "../src/lib/database-url.mjs";

const workspace = process.cwd();
// Deployment-provided values take precedence; .env.local supplies only values
// the process manager did not set.
config({ path: resolve(workspace, ".env.local"), override: false });
process.env.DATABASE_URL = requireLocalPostgresUrl();

process.env.PORT ||= "3012";
process.env.HOSTNAME ||= "0.0.0.0";

const releaseRoot = resolve(workspace, ".next-releases");
const activeReleaseAtBoot = existsSync(resolve(releaseRoot, ".active-release"))
  ? readFileSync(resolve(releaseRoot, ".active-release"), "utf8").trim()
  : "";
const releases = existsSync(releaseRoot)
  ? readdirSync(releaseRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^release-/.test(entry.name))
      .map((entry) => entry.name)
      // The active marker predates completion markers and is already a record
      // of a successfully selected release. New candidates require the marker.
      .filter((name) => name === activeReleaseAtBoot || existsSync(resolve(releaseRoot, name, ".release-complete")))
      .sort().reverse()
  : [];
const release = releases.find((name) => existsSync(resolve(releaseRoot, name, "standalone", "server.js")));
const distDir = release ? `.next-releases/${release}` : ".next";
process.env.PRICELENS_RELEASE_ID = release ?? "development";
const server = resolve(workspace, distDir, "standalone", "server.js");
if (!existsSync(server)) {
  throw new Error("Production server is missing; run npm run build first.");
}

// Run the installed CLI directly so Windows does not need a shell. Keep its
// output private: connection errors can include the configured database URL.
const migration = spawnSync(process.execPath, [
  resolve(workspace, "node_modules", "prisma", "build", "index.js"),
  "migrate", "deploy", "--schema", resolve(workspace, "prisma", "schema.prisma"),
], { cwd: workspace, env: process.env, encoding: "utf8" });
if (migration.error || migration.status !== 0) {
  throw new Error("PostgreSQL migrations failed; the production server was not started. Check the local cluster and migration history.");
}
console.log(`PostgreSQL migrations applied before startup. Serving release ${distDir}.`);

const internalSchedulerEnabled = process.env.INTERNAL_SCHEDULER_ENABLED?.toLowerCase() === "true";
if (internalSchedulerEnabled) {
  process.env.INTERNAL_SCHEDULER_RUNTIME = "true";
  const configured = process.env.CRON_SECRET?.trim();
  if (!configured || configured === "replace-with-a-long-random-secret") {
    // The protected route and scheduler run in this same process, so an
    // ephemeral secret provides authentication without persisting a credential.
    process.env.CRON_SECRET = randomBytes(32).toString("base64url");
  }
}

await import(pathToFileURL(server).href);

if (release) {
  const healthUrl = `http://127.0.0.1:${process.env.PORT}/api/health`;
  let healthy = false;
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(healthUrl, { signal: AbortSignal.timeout(2_000) });
      const status = await response.json().catch(() => null);
      if (response.ok && status?.ok === true && status?.database === "ok" && status?.release === release) {
        healthy = true;
        break;
      }
    } catch { /* server may still be binding the port */ }
    await new Promise((resolveWait) => setTimeout(resolveWait, 200));
  }
  if (!healthy) throw new Error(`Release ${release} did not pass its HTTP health check; it was not promoted.`);
  const previousRelease = activeReleaseAtBoot;
  writeFileSync(resolve(releaseRoot, ".active-release"), `${release}\n`);
  for (const entry of readdirSync(releaseRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^release-[0-9-]+$/.test(entry.name) || entry.name === release || entry.name === previousRelease) continue;
    const target = resolve(releaseRoot, entry.name);
    if (!target.startsWith(`${releaseRoot}${sep}`)) throw new Error("Release cleanup target escaped its root");
    rmSync(target, { recursive: true, force: true });
  }
}

if (internalSchedulerEnabled) {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error("Internal scheduler credential initialization failed");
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
      else console.log(`Scheduled sync: checked=${summary.checked ?? 0} due=${summary.due ?? 0} queued=${summary.queued ?? 0}`);
    } catch (error) {
      console.error(`Scheduled sync failed: ${error instanceof Error ? error.message : "unknown error"}`);
    } finally { running = false; }
  };
  setTimeout(() => void tick(), 15_000);
  setInterval(() => void tick(), intervalMinutes * 60_000);
  console.log(`Internal scheduler enabled (${intervalMinutes} minute check interval)`);
}
