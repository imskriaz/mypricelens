const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

export function requireImporterPostgresUrl(value = process.env.DATABASE_URL): string {
  if (!value) throw new Error("DATABASE_URL is required");
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("DATABASE_URL must be a valid PostgreSQL URL"); }
  if (!new Set(["postgresql:", "postgres:"]).has(url.protocol)) throw new Error("DATABASE_URL must use PostgreSQL");
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!LOOPBACK_HOSTS.has(hostname) && process.env.IMPORT_ALLOW_REMOTE_DATABASE !== "true") {
    throw new Error("Remote PostgreSQL requires IMPORT_ALLOW_REMOTE_DATABASE=true; prefer an SSH tunnel to loopback");
  }
  if (hostname !== "localhost" && !netAddressIsLiteral(hostname) && process.env.IMPORT_ALLOW_REMOTE_DATABASE !== "true") {
    throw new Error("DATABASE_URL host is not an approved loopback address");
  }
  return value;
}

function netAddressIsLiteral(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "::1";
}
