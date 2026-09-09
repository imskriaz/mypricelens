import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { config } from "dotenv";
import {
  EJS_TEMPLATE,
  renderNative,
  type BenchmarkRequest,
  type Lane,
  type ProductCard,
} from "./contract";
import { queryWithPg, queryWithPrismaOrm, queryWithPrismaSql } from "./query";

config({ path: ".env.local", override: false, quiet: true });

function requireLoopbackPostgres(value = process.env.STACK_BENCHMARK_DATABASE_URL ?? process.env.DATABASE_URL): string {
  if (!value) throw new Error("DATABASE_URL or STACK_BENCHMARK_DATABASE_URL is required");
  const url = new URL(value);
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    throw new Error("The stack benchmark only accepts loopback PostgreSQL");
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new Error("The stack benchmark requires PostgreSQL");
  }
  return value;
}

function withSingleConnection(value: string): string {
  const url = new URL(value);
  if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "1");
  return url.toString();
}

function percentile(values: number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0;
}

function stats(values: number[]) {
  return {
    meanMs: values.reduce((sum, value) => sum + value, 0) / Math.max(values.length, 1),
    p50Ms: percentile(values, 0.5),
    p95Ms: percentile(values, 0.95),
  };
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function main() {
  const lane = process.argv[2] as Lane;
  if (!["prisma-orm", "prisma-sql", "pg", "pg-ejs"].includes(lane)) {
    throw new Error(`Unknown benchmark lane: ${lane}`);
  }

  const iterations = Math.max(1, Number(process.env.STACK_BENCHMARK_ITERATIONS ?? 50));
  const warmups = Math.max(0, Number(process.env.STACK_BENCHMARK_WARMUPS ?? 10));
  const request: BenchmarkRequest = {
    countrySlug: process.env.STACK_BENCHMARK_COUNTRY ?? "bd",
    limit: Math.min(100, Math.max(1, Number(process.env.STACK_BENCHMARK_LIMIT ?? 24))),
    offset: Math.max(0, Number(process.env.STACK_BENCHMARK_OFFSET ?? 0)),
    cutoff: new Date(process.env.STACK_BENCHMARK_CUTOFF ?? "2020-01-01T00:00:00.000Z"),
  };
  if (!Number.isFinite(request.cutoff.getTime())) throw new Error("Invalid STACK_BENCHMARK_CUTOFF");

  const startedAt = performance.now();
  const connectionString = requireLoopbackPostgres();
  process.env.DATABASE_URL = withSingleConnection(connectionString);

  let close: () => Promise<void>;
  let query: () => Promise<{ cards: ProductCard[]; catalogRows: number }>;
  let render: (cards: ProductCard[]) => string;

  if (lane === "prisma-orm" || lane === "prisma-sql") {
    const { PrismaClient } = await import("@prisma/client");
    const db = new PrismaClient();
    await db.$connect();
    query = () => lane === "prisma-orm" ? queryWithPrismaOrm(db, request) : queryWithPrismaSql(db, request);
    close = () => db.$disconnect();
    render = (cards) => renderNative(request.countrySlug, cards);
  } else {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString, max: 1, min: 0 });
    await pool.query("SELECT 1");
    query = () => queryWithPg(pool, request);
    close = () => pool.end();
    if (lane === "pg-ejs") {
      const ejs = await import("ejs");
      const template = ejs.default.compile(EJS_TEMPLATE, { compileDebug: false });
      render = (cards) => template({ countrySlug: request.countrySlug, cards });
    } else {
      render = (cards) => renderNative(request.countrySlug, cards);
    }
  }

  const readyMs = performance.now() - startedAt;
  for (let index = 0; index < warmups; index += 1) {
    const result = await query();
    render(result.cards);
  }

  const elapsed: number[] = [];
  const queryElapsed: number[] = [];
  const renderElapsed: number[] = [];
  let lastResult = await query();
  let lastHtml = render(lastResult.cards);
  const cpuBefore = process.cpuUsage();
  const rssBefore = process.memoryUsage().rss;

  for (let index = 0; index < iterations; index += 1) {
    const requestStarted = performance.now();
    const queryStarted = performance.now();
    lastResult = await query();
    const renderStarted = performance.now();
    lastHtml = render(lastResult.cards);
    const finished = performance.now();
    queryElapsed.push(renderStarted - queryStarted);
    renderElapsed.push(finished - renderStarted);
    elapsed.push(finished - requestStarted);
  }

  const cpu = process.cpuUsage(cpuBefore);
  const memory = process.memoryUsage();
  const usage = process.resourceUsage();
  await close();

  process.stdout.write(`${JSON.stringify({
    lane,
    request: { ...request, cutoff: request.cutoff.toISOString() },
    iterations,
    warmups,
    readyMs,
    total: stats(elapsed),
    query: stats(queryElapsed),
    render: stats(renderElapsed),
    cpuMsPerRequest: (cpu.user + cpu.system) / 1_000 / iterations,
    rssBeforeBytes: rssBefore,
    rssAfterBytes: memory.rss,
    maxRssBytes: process.platform === "darwin" ? usage.maxRSS : usage.maxRSS * 1024,
    pageRows: lastResult.cards.length,
    catalogRows: lastResult.catalogRows,
    behaviorHash: hash(JSON.stringify(lastResult.cards)),
    htmlHash: hash(lastHtml),
  })}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
