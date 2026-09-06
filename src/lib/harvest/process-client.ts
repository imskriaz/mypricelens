import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { ProviderHarvestResult, ShopAdapterInput } from "./core/types";

/**
 * Run the scraper in a short-lived child process. Keeping the network/parser
 * heap outside the Next request process prevents a large provider page or a
 * browser escalation from taking down the web worker. The child is deliberately
 * one-shot: it exits after one bounded request, so memory is reclaimed by the
 * OS and a stuck provider can be killed safely.
 */
export async function harvestInProcess(input: ShopAdapterInput): Promise<ProviderHarvestResult> {
  const workspace = process.cwd();
  const worker = resolve(workspace, "src", "lib", "harvest", "process-worker.ts");
  const tsx = resolve(workspace, "node_modules", "tsx", "dist", "cli.mjs");
  if (!existsSync(worker) || !existsSync(tsx)) throw new Error("Harvest worker runtime is not installed");

  return new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, [tsx, worker], {
      cwd: workspace,
      env: { ...process.env, HARVEST_WORKER_CHILD: "1" },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timeout: NodeJS.Timeout;
    const finish = (error: Error | null, value?: ProviderHarvestResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error);
      else if (value) resolveResult(value);
      else reject(new Error("Harvest worker returned no result"));
    };
    timeout = setTimeout(() => {
      child.kill();
      finish(new Error("Harvest worker timed out"));
    }, Math.max(5_000, input.timeoutMs + 5_000));
    child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on("error", (error) => finish(error));
    child.on("close", (code) => {
      if (code !== 0) {
        finish(new Error(`Harvest worker exited with code ${code ?? "unknown"}${stderr.trim() ? `: ${stderr.trim().slice(0, 500)}` : ""}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout.trim()) as { ok?: boolean; result?: ProviderHarvestResult; error?: string };
        if (!parsed.ok || !parsed.result) finish(new Error(parsed.error || "Harvest worker failed"));
        else finish(null, parsed.result);
      } catch { finish(new Error("Harvest worker returned invalid JSON")); }
    });
    child.stdin.end(JSON.stringify(input));
  });
}
