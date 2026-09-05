import {
  cpSync,
  existsSync,
  readdirSync,
  rmSync,
  realpathSync,
  unlinkSync,
} from "node:fs";
import { resolve, sep } from "node:path";

const workspace = process.cwd();
const standalone = resolve(workspace, ".next", "standalone");

if (!existsSync(standalone)) {
  throw new Error("Next.js standalone output is missing; run next build first.");
}

cpSync(
  resolve(workspace, ".next", "static"),
  resolve(standalone, ".next", "static"),
  { recursive: true },
);
cpSync(resolve(workspace, "public"), resolve(standalone, "public"), {
  recursive: true,
});
cpSync(
  resolve(workspace, "prisma", "migrations"),
  resolve(standalone, "prisma", "migrations"),
  { recursive: true },
);
cpSync(resolve(workspace, "prisma", "schema.prisma"), resolve(standalone, "prisma", "schema.prisma"));

const artifactPrefix = `${standalone}${sep}`;
// Windows tracing can retain junctions into the development dependencies.
// Materialize them so the standalone package owns every runtime file.
function materializeLinks(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const target = resolve(directory, entry.name);
    if (!target.startsWith(artifactPrefix)) throw new Error("Artifact path escaped its root");
    if (entry.isSymbolicLink()) {
      const source = realpathSync(target);
      const dependencies = `${resolve(workspace, "node_modules")}${sep}`;
      if (!source.startsWith(dependencies)) throw new Error("Artifact link points outside project dependencies");
      unlinkSync(target);
      cpSync(source, target, { recursive: true, dereference: true });
    } else if (entry.isDirectory()) materializeLinks(target);
  }
}
materializeLinks(standalone);
for (const name of readdirSync(standalone)) {
  if (name !== ".z-ai-config" && name !== ".env" && !name.startsWith(".env.")) continue;

  const target = resolve(standalone, name);
  if (!target.startsWith(artifactPrefix)) {
    throw new Error("Refusing to remove a secret configuration file outside the artifact.");
  }
  rmSync(target, { force: true });
}

await import("./audit-artifact.mjs");
