import {
  cpSync,
  existsSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { resolve, sep } from "node:path";

const workspace = process.cwd();
const distDir = process.env.NEXT_DIST_DIR?.trim() || ".next";
const distRoot = resolve(workspace, distDir);
const standalone = resolve(distRoot, "standalone");

if (!existsSync(standalone)) {
  throw new Error("Next.js standalone output is missing; run next build first.");
}

const packagedDist = resolve(standalone, ".next");
const tracedDist = resolve(standalone, distDir);
if (tracedDist !== packagedDist) {
  if (!existsSync(tracedDist)) throw new Error("Traced standalone build directory is missing");
  const standalonePrefix = `${standalone}${sep}`;
  if (!packagedDist.startsWith(standalonePrefix) || !tracedDist.startsWith(standalonePrefix)) {
    throw new Error("Standalone build normalization escaped its artifact root");
  }
  rmSync(packagedDist, { recursive: true, force: true });
  renameSync(tracedDist, packagedDist);
  rmSync(resolve(standalone, ".next-releases"), { recursive: true, force: true });
}

cpSync(
  resolve(distRoot, "static"),
  resolve(packagedDist, "static"),
  { recursive: true },
);
cpSync(resolve(workspace, "public"), resolve(standalone, "public"), {
  recursive: true,
});
const packagedServiceWorker = resolve(standalone, "public", "sw.js");
const releaseId = process.env.PRICELENS_RELEASE_ID?.trim();
if (releaseId && existsSync(packagedServiceWorker)) {
  const serviceWorker = readFileSync(packagedServiceWorker, "utf8");
  const stamped = serviceWorker.replace(
    'const VERSION = "pricelens-development-v5";',
    `const VERSION = "pricelens-${releaseId}";`,
  );
  if (stamped === serviceWorker) throw new Error("Service-worker release marker was not found");
  writeFileSync(packagedServiceWorker, stamped);
}
cpSync(
  resolve(workspace, "prisma", "migrations"),
  resolve(standalone, "prisma", "migrations"),
  { recursive: true },
);
cpSync(resolve(workspace, "prisma", "schema.prisma"), resolve(standalone, "prisma", "schema.prisma"));

// A custom build distDir is embedded in Next's generated standalone server.
// The packaged server changes cwd to its own directory and owns a conventional
// `.next` directory, so retaining the workspace-relative build path makes all
// browser assets return 404. Normalize only the generated configuration line.
const serverPath = resolve(standalone, "server.js");
let serverSource = readFileSync(serverPath, "utf8");
const configPrefix = "const nextConfig = ";
const configStart = serverSource.indexOf(configPrefix);
const configEnd = configStart < 0 ? -1 : serverSource.indexOf("\n", configStart);
if (configStart < 0 || configEnd < 0) {
  throw new Error("Next.js standalone configuration was not found in server.js");
}
const nextConfig = JSON.parse(serverSource.slice(configStart + configPrefix.length, configEnd).trim());
nextConfig.distDir = ".next";
if ("distDirRoot" in nextConfig) nextConfig.distDirRoot = ".next";
serverSource = `${serverSource.slice(0, configStart)}${configPrefix}${JSON.stringify(nextConfig)}${serverSource.slice(configEnd)}`;
writeFileSync(serverPath, serverSource);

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
