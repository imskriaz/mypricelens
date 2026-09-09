import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, relative, resolve } from "node:path";
import { parse } from "dotenv";

const workspace = process.cwd();
const distDir = process.env.NEXT_DIST_DIR?.trim() || ".next";
const artifact = resolve(workspace, distDir, "standalone");
const failures = [];
for (const required of ["server.js", "prisma/schema.prisma", "prisma/migrations/migration_lock.toml", ".next/static", "public"]) {
  if (!existsSync(resolve(artifact, required))) failures.push(`Missing ${required}`);
}
const packagedServer = resolve(artifact, "server.js");
if (existsSync(packagedServer)) {
  const configLine = readFileSync(packagedServer, "utf8").split(/\r?\n/).find((line) => line.startsWith("const nextConfig = "));
  try {
    const packagedConfig = JSON.parse(configLine?.slice("const nextConfig = ".length) ?? "null");
    if (packagedConfig?.distDir !== ".next") failures.push("Standalone server does not resolve its packaged .next directory");
  } catch {
    failures.push("Standalone server configuration is invalid");
  }
}
const expectedRelease = process.env.PRICELENS_RELEASE_ID?.trim();
const packagedServiceWorker = resolve(artifact, "public", "sw.js");
if (expectedRelease && existsSync(packagedServiceWorker)) {
  const serviceWorker = readFileSync(packagedServiceWorker, "utf8");
  if (!serviceWorker.includes(`const VERSION = "pricelens-${expectedRelease}";`)) {
    failures.push("Service worker is not stamped with the packaged release ID");
  }
}

const envFile = resolve(workspace, ".env.local");
const config = existsSync(envFile) ? parse(readFileSync(envFile)) : {};
const secrets = [...new Set(Object.entries({ ...config, ...process.env })
  .filter(([key, value]) => /(?:SECRET|PASSWORD|TOKEN|API_KEY|DATABASE_URL)$/.test(key) && typeof value === "string" && value.length >= 8)
  .map(([, value]) => value))];
const aiConfigFile = resolve(workspace, ".z-ai-config");
if (existsSync(aiConfigFile)) {
  function collectSecrets(value, key = "") {
    if (value && typeof value === "object") {
      for (const [nestedKey, nested] of Object.entries(value)) collectSecrets(nested, nestedKey);
    } else if (typeof value === "string" && value.length >= 8 && /(?:secret|password|token|api.?key|credential)/i.test(key)) secrets.push(value);
  }
  collectSecrets(JSON.parse(readFileSync(aiConfigFile, "utf8")));
}
let filesChecked = 0;
function inspect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    const name = relative(artifact, path).replaceAll("\\", "/");
    if (entry.isSymbolicLink()) { failures.push(`Symbolic link in artifact: ${name}`); continue; }
    if (entry.isDirectory()) { inspect(path); continue; }
    filesChecked += 1;
    if (/^(?:\.env(?:\..*)?|\.z-ai-config)$/.test(basename(path)) || /\.(?:db|sqlite|sqlite3)(?:-wal|-shm)?$/i.test(path)) {
      failures.push(`Forbidden environment/database file: ${name}`);
    }
    const content = readFileSync(path);
    if (secrets.some((secret) => content.includes(Buffer.from(secret)))) failures.push(`Configured secret found in ${name}`);
  }
}
if (existsSync(artifact)) inspect(artifact);
else failures.push("Standalone artifact is missing");
const sourceMigrations = resolve(workspace, "prisma", "migrations");
let migrationsChecked = 0;
for (const entry of readdirSync(sourceMigrations, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const source = resolve(sourceMigrations, entry.name, "migration.sql");
  if (!existsSync(source)) continue;
  const packaged = resolve(artifact, "prisma", "migrations", entry.name, "migration.sql");
  if (!existsSync(packaged) || !readFileSync(source).equals(readFileSync(packaged))) failures.push(`Missing or changed migration: ${entry.name}`);
  migrationsChecked += 1;
}
if (failures.length) throw new Error(`Artifact audit failed:\n${failures.join("\n")}`);
console.log(`Artifact audit passed: ${filesChecked} files, ${migrationsChecked} matching migrations, no environment/database files or configured secret values.`);
