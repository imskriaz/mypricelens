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
