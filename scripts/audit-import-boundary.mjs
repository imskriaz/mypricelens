import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

const root = process.cwd();
async function files(directory) { const output = []; for (const entry of await readdir(directory, { withFileTypes: true })) { const path = join(directory, entry.name); if (entry.isDirectory()) output.push(...await files(path)); else if (/\.[cm]?[jt]sx?$/.test(entry.name)) output.push(path); } return output; }
const violations = [];
for (const file of await files(join(root, "imports", "src"))) {
  const source = await readFile(file, "utf8");
  if (/from\s+["'][^"']*(?:\.\.\/)+src\//.test(source) || /from\s+["']@\//.test(source)) violations.push(`${relative(root, file)} imports central application code`);
}
for (const file of await files(join(root, "src"))) {
  const source = await readFile(file, "utf8");
  if (/from\s+["'][^"']*imports\//.test(source)) violations.push(`${relative(root, file)} imports standalone importer code`);
  if (/from\s+["'](?:@\/lib\/)?(?:scraper|sync|price-proof)["']/.test(source)) violations.push(`${relative(root, file)} imports a provider runtime`);
}
if (violations.length) { console.error(violations.join("\n")); process.exit(1); }
const [centralSchema, importerSchema] = await Promise.all([
  readFile(join(root, "prisma", "schema.prisma"), "utf8"),
  readFile(join(root, "imports", "prisma", "schema.prisma"), "utf8"),
]);
if (centralSchema !== importerSchema) {
  console.error("Standalone importer schema is stale; run npm --prefix imports run schema:sync");
  process.exit(1);
}
console.log("Import boundary OK: central and standalone runtime code are decoupled.");
