import { spawn } from "node:child_process";
import { benchmarkUrl, readProjectDatabaseUrl } from "../benchmark/config.mjs";

const env = {
  ...process.env,
  STACK_BENCHMARK_DATABASE_URL: benchmarkUrl(readProjectDatabaseUrl()).toString(),
};
const child = spawn(process.execPath, ["--import", "tsx", "scripts/stack-benchmark/run.ts"], {
  cwd: process.cwd(),
  env,
  stdio: "inherit",
  windowsHide: true,
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exitCode = code ?? 1;
});

