import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";

const workspace = process.cwd();
const releaseId = `release-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${process.pid}`;
const distDir = `.next-releases/${releaseId}`;
const releaseRoot = resolve(workspace, distDir);
mkdirSync(resolve(workspace, ".next-releases"), { recursive: true });

const env = { ...process.env, NEXT_DIST_DIR: distDir, PRICELENS_RELEASE_ID: releaseId };
const nextCli = resolve(workspace, "node_modules", "next", "dist", "bin", "next");
const build = spawnSync(process.execPath, [nextCli, "build"], { cwd: workspace, env, stdio: "inherit" });
if (build.error || build.status !== 0) {
  throw new Error(`Production build failed in ${distDir}; the currently running release was not touched.`);
}
if (!existsSync(resolve(releaseRoot, "standalone", "server.js"))) {
  throw new Error(`Production build completed without a standalone server in ${distDir}.`);
}
// Next adds generated type globs to tsconfig during a build. They must not
// point at a single ephemeral release, otherwise the next build inherits a
// stale path and the source tree becomes dependent on an old artifact.
const tsconfigPath = resolve(workspace, "tsconfig.json");
const tsconfig = JSON.parse(readFileSync(tsconfigPath, "utf8"));
if (Array.isArray(tsconfig.include)) {
  tsconfig.include = tsconfig.include.filter((entry) => typeof entry !== "string" || !entry.startsWith(".next-releases/"));
  writeFileSync(tsconfigPath, `${JSON.stringify(tsconfig, null, 2)}\n`);
}
const packageStep = spawnSync(process.execPath, [resolve(workspace, "scripts", "package-standalone.mjs")], { cwd: workspace, env, stdio: "inherit" });
if (packageStep.error || packageStep.status !== 0) {
  throw new Error(`Standalone packaging failed in ${distDir}; the currently running release was not touched.`);
}
// Startup selects only fully packaged releases. Next writes server.js before
// the standalone files and artifact checks are complete, so its presence alone
// is not a safe promotion signal.
writeFileSync(resolve(releaseRoot, ".release-complete"), `${releaseId}\n`);
// Keep disk use bounded: one active release and one completed candidate are
// sufficient for a no-downtime build. The startup script retires the old
// active release after the candidate is selected.
const releasesRoot = resolve(workspace, ".next-releases");
const activeMarker = resolve(releasesRoot, ".active-release");
const activeRelease = existsSync(activeMarker) ? readFileSync(activeMarker, "utf8").trim() : "";
for (const entry of readdirSync(releasesRoot, { withFileTypes: true })) {
  if (!entry.isDirectory() || !/^release-[0-9-]+$/.test(entry.name) || entry.name === releaseId || entry.name === activeRelease) continue;
  const target = resolve(releasesRoot, entry.name);
  if (!target.startsWith(`${releasesRoot}${sep}`)) throw new Error("Release cleanup target escaped its root");
  rmSync(target, { recursive: true, force: true });
}
console.log(`Production release ready: ${distDir}`);
