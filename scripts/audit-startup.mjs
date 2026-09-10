import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, sep } from "node:path";
import { markReleaseFailed, selectRelease } from "./release-selection.mjs";

const start = resolve(process.cwd(), "scripts", "start.mjs");
const temporaryRoot = resolve(tmpdir());
const auditDirectory = mkdtempSync(resolve(temporaryRoot, "pricelens-startup-"));
assert(auditDirectory.startsWith(`${temporaryRoot}${sep}`));
try {
  for (const [label, value, expected] of [
    ["missing URL", undefined, "DATABASE_URL is required"],
    ["non-PostgreSQL URL", "https://127.0.0.1/database", "DATABASE_URL must use postgresql:// or postgres://"],
    ["non-loopback URL", "postgresql://example.invalid/database", "DATABASE_URL must target local PostgreSQL on a loopback host"],
  ]) {
    const env = { ...process.env };
    if (value === undefined) delete env.DATABASE_URL;
    else env.DATABASE_URL = value;
    const result = spawnSync(process.execPath, [start], { cwd: auditDirectory, env, encoding: "utf8", timeout: 10_000 });
    assert.equal(result.error, undefined, `Could not run startup check: ${label}`);
    assert.notEqual(result.status, 0, `Startup accepted ${label}`);
    assert(result.stderr.includes(expected), `Startup did not clearly reject ${label}`);
    assert(!result.stdout.includes("PostgreSQL migrations applied"), `Startup attempted migrations with ${label}`);
  }

  const releaseRoot = resolve(auditDirectory, ".next-releases");
  const makeRelease = (name, { complete = false, failed = false } = {}) => {
    const standalone = resolve(releaseRoot, name, "standalone");
    mkdirSync(standalone, { recursive: true });
    writeFileSync(resolve(standalone, "server.js"), "// audit fixture\n");
    if (complete) writeFileSync(resolve(releaseRoot, name, ".release-complete"), "complete\n");
    if (failed) writeFileSync(resolve(releaseRoot, name, ".release-failed"), "failed\n");
  };
  makeRelease("release-20260101000000-1");
  makeRelease("release-20260102000000-2", { complete: true });
  makeRelease("release-20260103000000-3", { complete: true, failed: true });
  makeRelease("release-20260104000000-4");

  assert.equal(
    selectRelease(releaseRoot, "release-20260101000000-1"),
    "release-20260102000000-2",
    "Newest complete, healthy candidate should be selected before the active fallback",
  );
  markReleaseFailed(releaseRoot, "release-20260102000000-2");
  assert(existsSync(resolve(releaseRoot, "release-20260102000000-2", ".release-failed")));
  assert.equal(
    selectRelease(releaseRoot, "release-20260101000000-1"),
    "release-20260101000000-1",
    "A failed candidate should be skipped in favor of the last known-good active release",
  );
  assert.throws(() => markReleaseFailed(releaseRoot, "../escape"), /Invalid release name/);

  console.log("Startup audit passed: invalid database URLs fail early and failed releases roll back to the active release.");
} finally {
  rmSync(auditDirectory, { recursive: true, force: true });
}
