const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export function requireLocalPostgresUrl(value = process.env.DATABASE_URL) {
  if (!value) {
    throw new Error("DATABASE_URL is required");
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL");
  }

  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error("DATABASE_URL must use postgresql:// or postgres://");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!LOOPBACK_HOSTS.has(hostname)) {
    throw new Error("DATABASE_URL must target local PostgreSQL on a loopback host");
  }

  return value;
}
