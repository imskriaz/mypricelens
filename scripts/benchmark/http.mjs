import { monitorEventLoopDelay, performance } from "node:perf_hooks";

const baseUrl = process.env.BENCHMARK_BASE_URL ?? "http://127.0.0.1:3012";
const iterations = Math.max(1, Number(process.env.BENCHMARK_HTTP_ITERATIONS ?? 5));
const timeoutMs = Math.max(1_000, Number(process.env.BENCHMARK_HTTP_TIMEOUT_MS ?? 30_000));
const levels = (process.env.BENCHMARK_HTTP_CONCURRENCY ?? "1,5,20")
  .split(",").map((value) => Number(value.trim())).filter((value) => Number.isInteger(value) && value > 0);
const routes = (process.env.BENCHMARK_HTTP_ROUTES ?? "/bd,/bd/marketplace/products,/bd/activity,/api/health")
  .split(",").map((value) => value.trim()).filter(Boolean);

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0;
}

async function request(path) {
  const started = performance.now();
  const response = await fetch(new URL(path, baseUrl), {
    headers: { "cache-control": "no-cache", accept: "text/html,application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.arrayBuffer();
  return { path, status: response.status, ok: response.ok, durationMs: performance.now() - started, bytes: body.byteLength };
}

const histogram = monitorEventLoopDelay({ resolution: 20 });
histogram.enable();
const rows = [];
for (const concurrency of levels) {
  const samples = [];
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const sample = [];
    for (let offset = 0; offset < routes.length; offset += concurrency) {
      sample.push(...await Promise.all(routes.slice(offset, offset + concurrency).map((path) => request(path))));
    }
    samples.push(...sample);
  }
  for (const path of routes) {
    const pathRows = samples.filter((row) => row.path === path);
    rows.push({
      concurrency,
      path,
      requests: pathRows.length,
      failures: pathRows.filter((row) => !row.ok).length,
      p50Ms: Number(percentile(pathRows.map((row) => row.durationMs), 0.5).toFixed(2)),
      p95Ms: Number(percentile(pathRows.map((row) => row.durationMs), 0.95).toFixed(2)),
      meanBytes: Math.round(pathRows.reduce((sum, row) => sum + row.bytes, 0) / Math.max(pathRows.length, 1)),
    });
  }
}
histogram.disable();
console.log(JSON.stringify({
  measuredAt: new Date().toISOString(),
  baseUrl,
  iterations,
  routes,
  process: { rssBytes: process.memoryUsage().rss, heapUsedBytes: process.memoryUsage().heapUsed, cpu: process.cpuUsage() },
  eventLoopDelayMs: { p50: Number((histogram.percentile(50) / 1e6).toFixed(3)), p95: Number((histogram.percentile(95) / 1e6).toFixed(3)), max: Number((histogram.max / 1e6).toFixed(3)) },
  rows,
}, null, 2));

