import {
  cpSync,
  existsSync,
  readdirSync,
  rmSync,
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

const artifactPrefix = `${standalone}${sep}`;
for (const name of readdirSync(standalone)) {
  if (name !== ".env" && !name.startsWith(".env.")) continue;

  const target = resolve(standalone, name);
  if (!target.startsWith(artifactPrefix)) {
    throw new Error("Refusing to remove an environment file outside the artifact.");
  }
  rmSync(target, { force: true });
}
