import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import {
  BENCHMARK_DATABASE,
  benchmarkUrl,
  maintenanceUrl,
  readProjectDatabaseUrl,
  redactDatabaseIdentity,
} from "./config.mjs";

function option(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function run(command, args, env) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    env,
    stdio: "inherit",
    shell: false,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} exited ${result.status}`);
}

async function main() {
  const scale = Number(option("--scale") ?? "1000");
  if (![1_000, 10_000, 100_000].includes(scale)) {
    throw new Error("--scale must be 1000, 10000, or 100000");
  }
  if (scale === 100_000 && process.env.ALLOW_100K_BENCHMARK !== "1") {
    throw new Error("100k is opt-in: set ALLOW_100K_BENCHMARK=1 after confirming the hardware/storage budget");
  }
  const asOf = option("--as-of") ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !Number.isFinite(Date.parse(`${asOf}T12:00:00.000Z`))) {
    throw new Error("--as-of must be a valid YYYY-MM-DD date");
  }
  const reset = process.argv.includes("--reset");
  const source = readProjectDatabaseUrl();
  const target = benchmarkUrl(source);
  const admin = new PrismaClient({ datasourceUrl: maintenanceUrl(source).toString() });
  try {
    const rows = await admin.$queryRaw`SELECT datname FROM pg_database WHERE datname = ${BENCHMARK_DATABASE}`;
    if (rows.length && !reset) {
      throw new Error(`Benchmark database already exists; rerun with --reset to replace only ${BENCHMARK_DATABASE}`);
    }
    if (!rows.length) {
      // The identifier is a fixed constant, never user input.
      await admin.$executeRawUnsafe(`CREATE DATABASE "${BENCHMARK_DATABASE}"`);
    }
  } finally {
    await admin.$disconnect();
  }

  const env = {
    ...process.env,
    DATABASE_URL: target.toString(),
    INTERNAL_SCHEDULER_ENABLED: "false",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  run(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], env);
  run(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/benchmark/seed.ts", "--scale", String(scale), "--as-of", asOf, "--reset"], env);
  run(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/benchmark/counts.ts", "--expect-scale", String(scale)], env);
  console.log(JSON.stringify({ ok: true, target: redactDatabaseIdentity(target), scale, asOf }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
