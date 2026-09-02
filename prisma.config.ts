import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";
import { requireLocalPostgresUrl } from "./src/lib/database-url.mjs";

// PriceLens uses only the project-owned loopback PostgreSQL cluster.
loadEnv({ path: ".env.local", override: true });
process.env.DATABASE_URL = requireLocalPostgresUrl();

export default defineConfig({
  earlyAccess: true,
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
});
