import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";

const releaseNamePattern = /^release-[0-9-]+$/;

function releasePath(releaseRoot, releaseName) {
  if (!releaseNamePattern.test(releaseName)) {
    throw new Error("Invalid release name");
  }
  const target = resolve(releaseRoot, releaseName);
  if (!target.startsWith(`${resolve(releaseRoot)}${sep}`)) {
    throw new Error("Release target escaped its root");
  }
  return target;
}

export function selectRelease(releaseRoot, activeRelease = "") {
  if (!existsSync(releaseRoot)) return null;

  const candidates = readdirSync(releaseRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && releaseNamePattern.test(entry.name))
    .map((entry) => entry.name)
    .filter((name) => {
      const target = releasePath(releaseRoot, name);
      const hasServer = existsSync(resolve(target, "standalone", "server.js"));
      if (!hasServer) return false;
      if (name === activeRelease) return true;
      return existsSync(resolve(target, ".release-complete"))
        && !existsSync(resolve(target, ".release-failed"));
    })
    .sort()
    .reverse();

  return candidates[0] ?? null;
}

export function markReleaseFailed(releaseRoot, releaseName) {
  const target = releasePath(releaseRoot, releaseName);
  writeFileSync(
    resolve(target, ".release-failed"),
    `${new Date().toISOString()} health check failed before promotion\n`,
    "utf8",
  );
}
