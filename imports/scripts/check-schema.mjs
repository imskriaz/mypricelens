import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const importsRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const local = await readFile(resolve(importsRoot, "prisma", "schema.prisma"));
try {
  const central = await readFile(resolve(importsRoot, "..", "prisma", "schema.prisma"));
  if (!local.equals(central)) throw new Error("Standalone importer schema is stale; run npm --prefix imports run schema:sync");
  console.log("Standalone importer schema matches the central schema.");
} catch (error) {
  if (error?.code === "ENOENT") console.log("Standalone installation detected; local Prisma schema is available.");
  else throw error;
}
