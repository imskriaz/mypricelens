import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, sep } from "node:path";

const start = resolve(process.cwd(), ".zscripts", "start.mjs");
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
  console.log("Startup audit passed: missing, non-PostgreSQL, and non-loopback URLs fail before migrations or serving.");
} finally {
  rmSync(auditDirectory, { recursive: true, force: true });
}
