import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import type { Lane } from "./contract";

type LaneResult = {
  lane: Lane;
  iterations: number;
  readyMs: number;
  total: { meanMs: number; p50Ms: number; p95Ms: number };
  query: { meanMs: number; p50Ms: number; p95Ms: number };
  render: { meanMs: number; p50Ms: number; p95Ms: number };
  cpuMsPerRequest: number;
  rssAfterBytes: number;
  maxRssBytes: number;
  pageRows: number;
  catalogRows: number;
  behaviorHash: string;
  htmlHash: string;
};

const lanes: Lane[] = ["prisma-orm", "prisma-sql", "pg", "pg-ejs"];
const worker = resolve(fileURLToPath(new URL("./worker.ts", import.meta.url)));

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function runWorker(lane: Lane): Promise<LaneResult> {
  return new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", worker, lane], {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code !== 0) {
        reject(new Error(`${lane} worker exited ${code}: ${stderr.trim()}`));
        return;
      }
      try {
        resolveResult(JSON.parse(stdout.trim()) as LaneResult);
      } catch (error) {
        reject(new Error(`${lane} returned invalid JSON: ${stdout}\n${stderr}`, { cause: error }));
      }
    });
  });
}

async function main() {
  const samples = Math.max(1, Number(process.env.STACK_BENCHMARK_SAMPLES ?? 3));
  const results = new Map<Lane, LaneResult[]>();
  for (const lane of lanes) results.set(lane, []);

  // Interleave lanes by sample so machine drift does not consistently favor a
  // candidate. Every lane gets a fresh process for every cold-start sample.
  for (let sample = 0; sample < samples; sample += 1) {
    for (const lane of lanes) {
      results.get(lane)!.push(await runWorker(lane));
    }
  }

  const all = [...results.values()].flat();
  const behaviorHashes = new Set(all.map((result) => result.behaviorHash));
  const htmlHashes = new Set(all.map((result) => result.htmlHash));
  assert.equal(behaviorHashes.size, 1, "data behavior differs between stack lanes");
  assert.equal(htmlHashes.size, 1, "rendered HTML differs between stack lanes");
  assert.equal(new Set(all.map((result) => result.catalogRows)).size, 1, "catalog counts differ between lanes");

  const summary = lanes.map((lane) => {
    const values = results.get(lane)!;
    return {
      lane,
      coldReadyP50Ms: median(values.map((value) => value.readyMs)),
      warmP50Ms: median(values.map((value) => value.total.p50Ms)),
      warmP95Ms: median(values.map((value) => value.total.p95Ms)),
      queryP50Ms: median(values.map((value) => value.query.p50Ms)),
      renderP50Ms: median(values.map((value) => value.render.p50Ms)),
      cpuMsPerRequest: median(values.map((value) => value.cpuMsPerRequest)),
      rssAfterMiB: median(values.map((value) => value.rssAfterBytes)) / 1024 / 1024,
      maxRssMiB: median(values.map((value) => value.maxRssBytes)) / 1024 / 1024,
    };
  });

  const reference = summary.find((value) => value.lane === "prisma-orm")!;
  const candidate = summary.find((value) => value.lane === "pg-ejs")!;
  const cpuImprovement = 1 - candidate.cpuMsPerRequest / reference.cpuMsPerRequest;
  const rssImprovement = 1 - candidate.rssAfterMiB / reference.rssAfterMiB;
  const noLatencyRegression = candidate.warmP95Ms <= reference.warmP95Ms * 1.05;
  const routeGate = (cpuImprovement >= 0.30 || rssImprovement >= 0.30) && noLatencyRegression;
  const catalogRows = all[0]?.catalogRows ?? 0;
  const adequateFixture = catalogRows >= 100;

  console.table(summary.map((value) => ({
    lane: value.lane,
    "cold ready p50 ms": value.coldReadyP50Ms.toFixed(2),
    "warm p50 ms": value.warmP50Ms.toFixed(3),
    "warm p95 ms": value.warmP95Ms.toFixed(3),
    "CPU ms/request": value.cpuMsPerRequest.toFixed(3),
    "RSS MiB": value.rssAfterMiB.toFixed(1),
  })));
  console.log(JSON.stringify({
    parity: { data: true, html: true },
    fixture: { catalogRows, adequate: adequateFixture, minimumCatalogRows: 100 },
    routeGate: {
      threshold: ">=30% CPU/request or process RSS improvement, <=5% p95 regression",
      cpuImprovementPercent: cpuImprovement * 100,
      rssImprovementPercent: rssImprovement * 100,
      noLatencyRegression,
      passed: routeGate && adequateFixture,
    },
    rewriteDecision: "HOLD",
    reason: adequateFixture
      ? "One listing route cannot prove full behavior parity or total-system capacity; home, detail, signed-in form, browser, error-rate, and migration-cost evidence remain required."
      : "The local catalog is too small for a rewrite decision, and the full parity/system evidence remains required.",
  }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

