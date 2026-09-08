import { copyFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const importsRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(importsRoot, "..", "prisma", "schema.prisma");
const destination = resolve(importsRoot, "prisma", "schema.prisma");
await mkdir(dirname(destination), { recursive: true });
await copyFile(source, destination);
console.log("Standalone importer Prisma schema synchronized.");
