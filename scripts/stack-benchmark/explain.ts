import { benchmarkUrl, readProjectDatabaseUrl } from "../benchmark/config.mjs";
import { PRODUCT_CARD_SQL } from "./query";
import { PUBLISHED_PRICE_SOURCES } from "./contract";
import { Pool } from "pg";

async function main() {
  const url = benchmarkUrl(readProjectDatabaseUrl()).toString();
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    const sql = `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${PRODUCT_CARD_SQL}`;
    const result = await pool.query<{ "QUERY PLAN": unknown }>(sql, ["bd", 24, 0, [...PUBLISHED_PRICE_SOURCES], new Date("2020-01-01T00:00:00.000Z")]);
    console.log(JSON.stringify({ database: "mypricelens_benchmark", plan: result.rows[0]?.["QUERY PLAN"] }, null, 2));
  } finally {
    await pool.end();
  }
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
