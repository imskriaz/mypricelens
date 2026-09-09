import { PrismaClient } from "@prisma/client";
import {
  BENCHMARK_DATABASE,
  maintenanceUrl,
  readProjectDatabaseUrl,
  redactDatabaseIdentity,
} from "./config.mjs";

async function main() {
  if (!process.argv.includes("--confirm-drop-mypricelens-benchmark")) {
    throw new Error("Destructive cleanup requires --confirm-drop-mypricelens-benchmark");
  }
  const source = readProjectDatabaseUrl();
  const adminUrl = maintenanceUrl(source);
  const admin = new PrismaClient({ datasourceUrl: adminUrl.toString() });
  try {
    const current = await admin.$queryRaw`SELECT current_database() AS name`;
    if (current[0]?.name !== "postgres") throw new Error("Cleanup must connect through the postgres maintenance database");
    const exists = await admin.$queryRaw`SELECT datname FROM pg_database WHERE datname = ${BENCHMARK_DATABASE}`;
    if (!exists.length) {
      console.log(JSON.stringify({ ok: true, removed: false, reason: "not-found", target: BENCHMARK_DATABASE }));
      return;
    }
    await admin.$executeRaw`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = ${BENCHMARK_DATABASE} AND pid <> pg_backend_pid()`;
    // Fixed identifier guarded above; PostgreSQL does not parameterize identifiers.
    await admin.$executeRawUnsafe(`DROP DATABASE "${BENCHMARK_DATABASE}"`);
    console.log(JSON.stringify({ ok: true, removed: true, target: redactDatabaseIdentity(new URL(`postgresql://${adminUrl.host}/${BENCHMARK_DATABASE}`)) }));
  } finally {
    await admin.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
