import { createHash } from "node:crypto";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local", quiet: true });

type DatabaseRow = Record<string, unknown>;
type ForeignKey = {
  table_name: string;
  column_name: string;
  foreign_table_name: string;
  foreign_column_name: string;
};

function quoteIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

function comparable(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (value && typeof value === "object" && "toString" in value) {
    const constructorName = value.constructor?.name;
    if (constructorName === "Decimal") return String(value);
  }
  if (Array.isArray(value)) return value.map(comparable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as DatabaseRow)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, nested]) => [key, comparable(nested)]),
    );
  }
  return value;
}

function stableJson(value: unknown): string {
  return JSON.stringify(comparable(value));
}

async function main() {
  const { db } = await import("../src/lib/db");

  const tables = await db.$queryRaw<Array<{ table_name: string }>>`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name <> '_prisma_migrations'
    ORDER BY table_name
  `;
  const primaryKeys = await db.$queryRaw<Array<{ table_name: string; column_name: string }>>`
    SELECT tc.table_name, kcu.column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
    WHERE tc.table_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY'
    ORDER BY tc.table_name, kcu.ordinal_position
  `;
  const foreignKeys = await db.$queryRaw<ForeignKey[]>`
    SELECT
      tc.table_name,
      kcu.column_name,
      ccu.table_name AS foreign_table_name,
      ccu.column_name AS foreign_column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name
     AND ccu.table_schema = tc.table_schema
    WHERE tc.table_schema = 'public' AND tc.constraint_type = 'FOREIGN KEY'
    ORDER BY tc.table_name, kcu.column_name
  `;
  const generatedColumns = await db.$queryRaw<Array<{ table_name: string; column_name: string }>>`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_default IS NOT NULL
      AND (
        column_default ILIKE '%current_timestamp%'
        OR column_default ILIKE '%now()%'
      )
  `;

  const pkByTable = new Map(primaryKeys.map((row) => [row.table_name, row.column_name]));
  const generatedByTable = new Map<string, Set<string>>();
  for (const row of generatedColumns) {
    const columns = generatedByTable.get(row.table_name) ?? new Set<string>();
    columns.add(row.column_name);
    generatedByTable.set(row.table_name, columns);
  }
  const volatileColumns = new Set(["imageCheckedAt"]);
  const fkByTable = new Map<string, ForeignKey[]>();
  for (const fk of foreignKeys) {
    const entries = fkByTable.get(fk.table_name) ?? [];
    entries.push(fk);
    fkByTable.set(fk.table_name, entries);
  }

  const rowsByTable = new Map<string, DatabaseRow[]>();
  const counts: Record<string, number> = {};
  for (const { table_name: table } of tables) {
    const rows = await db.$queryRawUnsafe<DatabaseRow[]>(
      `SELECT * FROM ${quoteIdentifier(table)}`,
    );
    rowsByTable.set(table, rows);
    counts[table] = rows.length;
  }

  // Database IDs and server-generated timestamps legitimately change on each
  // reset. Build content-addressed row tokens, then refine them with referenced
  // row tokens. This avoids unstable ordering when two countries contain rows
  // with the same scalar shape (for example similarly named categories).
  let idTokens = new Map<string, string>();
  const seedShapes = new Map<string, DatabaseRow>();
  for (const { table_name: table } of tables) {
    const pk = pkByTable.get(table);
    if (!pk) throw new Error(`No primary key found for ${table}`);
    const omitted = new Set([
      pk,
      ...volatileColumns,
      ...(generatedByTable.get(table) ?? []),
      ...(fkByTable.get(table) ?? []).map((fk) => fk.column_name),
      ...Object.keys(rowsByTable.get(table)?.[0] ?? {}).filter((column) => /(?:id|at)$/i.test(column)),
    ]);
    for (const row of rowsByTable.get(table) ?? []) {
      const key = `${table}:${String(row[pk])}`;
      const shape = Object.fromEntries(
        Object.entries(row)
          .filter(([column]) => !omitted.has(column))
          .sort(([left], [right]) => left.localeCompare(right)),
      );
      seedShapes.set(key, shape);
      idTokens.set(key, createHash("sha256").update(`${table}:${stableJson(shape)}`).digest("hex"));
    }
  }
  // A fixed number of refinement rounds is deterministic for both acyclic and
  // self-referential graphs; it captures relationship structure without ever
  // incorporating volatile database IDs.
  for (let round = 0; round < 12; round += 1) {
    const refined = new Map<string, string>();
    for (const { table_name: table } of tables) {
      const pk = pkByTable.get(table)!;
      const fks = fkByTable.get(table) ?? [];
      for (const row of rowsByTable.get(table) ?? []) {
        const key = `${table}:${String(row[pk])}`;
        const relations = Object.fromEntries(fks.map((fk) => {
          const value = row[fk.column_name];
          return [fk.column_name, value == null ? null : idTokens.get(`${fk.foreign_table_name}:${String(value)}`) ?? "DANGLING"];
        }));
        refined.set(key, createHash("sha256").update(`${table}:${stableJson(seedShapes.get(key))}:${stableJson(relations)}`).digest("hex"));
      }
    }
    idTokens = refined;
  }

  let foreignKeysChecked = 0;
  const snapshot: Record<string, unknown[]> = {};
  for (const { table_name: table } of tables) {
    const pk = pkByTable.get(table)!;
    const generated = generatedByTable.get(table) ?? new Set<string>();
    const fks = new Map((fkByTable.get(table) ?? []).map((fk) => [fk.column_name, fk]));
    const normalized = (rowsByTable.get(table) ?? []).map((row) => {
      const clean: DatabaseRow = {};
      for (const [column, value] of Object.entries(row).sort(([a], [b]) => a.localeCompare(b))) {
        const fk = fks.get(column);
        if (fk && value != null) {
          const token = idTokens.get(`${fk.foreign_table_name}:${String(value)}`);
          if (!token) {
            throw new Error(`${table}.${column} contains a dangling foreign key`);
          }
          foreignKeysChecked += 1;
          clean[column] = token;
        } else if (fk) {
          clean[column] = null;
        } else if (column === pk || generated.has(column) || volatileColumns.has(column) || /(?:id|at)$/i.test(column)) {
          continue;
        } else {
          clean[column] = comparable(value);
        }
      }
      return clean;
    });
    snapshot[table] = normalized.sort((a, b) => stableJson(a).localeCompare(stableJson(b)));
  }

  const simulationLeaks = await db.shop.count({
    where: { adapterMode: "simulation", syncEnabled: true },
  });
  if (simulationLeaks !== 0) {
    throw new Error(`${simulationLeaks} simulation shop(s) are enabled for scheduled publication`);
  }

  const fingerprint = createHash("sha256").update(stableJson(snapshot)).digest("hex");
  const tableFingerprints = Object.fromEntries(Object.entries(snapshot).map(([table, rows]) => [table, createHash("sha256").update(stableJson(rows)).digest("hex")]));
  console.log(JSON.stringify({ fingerprint, counts, foreignKeysChecked, tableFingerprints }));
  await db.$disconnect();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
