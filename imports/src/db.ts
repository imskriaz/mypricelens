import { PrismaClient } from "@prisma/client";
import { resolve } from "node:path";
import { config } from "dotenv";
import { requireImporterPostgresUrl } from "./database-url";

const envFile = process.env.IMPORT_ENV_FILE ?? (process.cwd().endsWith("imports") ? resolve(process.cwd(), "..", ".env.local") : resolve(process.cwd(), ".env.local"));
config({ path: envFile, override: false });
requireImporterPostgresUrl();

const globalForPrisma = globalThis as unknown as { importerPrisma?: PrismaClient };
export const db = globalForPrisma.importerPrisma ?? new PrismaClient({ log: ["error", "warn"] });
if (process.env.NODE_ENV !== "production") globalForPrisma.importerPrisma = db;
