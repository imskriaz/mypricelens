import { config as loadEnv } from "dotenv";

export const BENCHMARK_DATABASE = "mypricelens_benchmark";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export function readProjectDatabaseUrl() {
  loadEnv({ path: ".env.local", override: false, quiet: true });
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is required (normally from ignored .env.local)");
  return validatePostgresUrl(value);
}

export function validatePostgresUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL");
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error("DATABASE_URL must use postgresql:// or postgres://");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new Error("Benchmark commands only accept a loopback PostgreSQL host");
  }
  return url;
}

export function benchmarkUrl(source = readProjectDatabaseUrl()) {
  const url = new URL(source);
  url.pathname = `/${BENCHMARK_DATABASE}`;
  return url;
}

export function maintenanceUrl(source = readProjectDatabaseUrl()) {
  const url = new URL(source);
  url.pathname = "/postgres";
  return url;
}

export function requireBenchmarkUrl(value = process.env.DATABASE_URL) {
  if (!value) throw new Error("DATABASE_URL is required");
  const url = validatePostgresUrl(value);
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (database !== BENCHMARK_DATABASE) {
    throw new Error(`Refusing benchmark mutation: database must be exactly ${BENCHMARK_DATABASE}`);
  }
  return url;
}

export function redactDatabaseIdentity(url) {
  return {
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port: url.port || "5432",
  };
}
