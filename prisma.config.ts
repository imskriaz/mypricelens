import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";
import { requireLocalPostgresUrl } from "./src/lib/database-url.mjs";

// PriceLens uses only the project-owned loopback PostgreSQL cluster.
// Explicit DATABASE_URL values (for migration CI and isolated verification)
// take precedence; normal local commands still load the ignored .env.local.
loadEnv({ path: ".env.local", override: false });
process.env.DATABASE_URL = requireLocalPostgresUrl();

export default defineConfig({
  earlyAccess: true,
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
});
