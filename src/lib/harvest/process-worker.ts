import { harvestProviderLocal } from "./index";
import type { ShopAdapterInput } from "./core/types";

let body = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => { body += chunk; });
process.stdin.on("end", async () => {
  try {
    const input = JSON.parse(body) as ShopAdapterInput;
    const result = await harvestProviderLocal(input);
    process.stdout.write(JSON.stringify({ ok: true, result }));
  } catch (error) {
    process.stdout.write(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "Unknown harvest worker error" }));
    process.exitCode = 1;
  }
});
