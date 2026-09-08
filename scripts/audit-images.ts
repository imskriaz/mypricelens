import assert from "node:assert/strict";
import { createImageChecker } from "../imports/src/images";

async function within<T>(promise: Promise<T>, ms = 2_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Image audit exceeded ${ms}ms`)), ms);
    })]);
  } finally { clearTimeout(timer); }
}

async function main() {
  const requests = new Map<string, number>();
  let clock = 1_000;
  const probe = async (raw: string) => {
    const path = new URL(raw).pathname;
    requests.set(path, (requests.get(path) ?? 0) + 1);
    if (path === "/timeout") throw new Error("Resource probe timed out");
    if (path === "/concurrent") await new Promise((resolve) => setTimeout(resolve, 30));
    if (path === "/error") return { url: raw, status: 503, contentType: "text/plain", bytes: null, method: "GET" as const };
    if (path === "/html") return { url: raw, status: 200, contentType: "text/html", bytes: 30, method: "GET" as const };
    if (path === "/huge") return { url: raw, status: 200, contentType: "image/png", bytes: 100 * 1024 * 1024, method: "HEAD" as const };
    return { url: raw, status: 200, contentType: "image/png", bytes: 123, method: "HEAD" as const };
  };
  const checker = createImageChecker(probe, { ttlMs: 100, capacity: 3, now: () => clock });

  assert.equal((await checker.check("file:///bad.png")).reason, "invalid URL");
  assert.deepEqual(await within(checker.check("https://images.example/head")), {
    ok: true, status: 200, contentType: "image/png", bytes: 123, reason: "HEAD",
  });
  await checker.check("https://images.example/head");
  assert.equal(requests.get("/head"), 1, "Cached verdict should avoid network requests");
  await checker.check("https://images.example/head", { fresh: true });
  assert.equal(requests.get("/head"), 2, "Fresh checks should replace the cached verdict");

  await within(Promise.all(Array.from({ length: 20 }, () => checker.check("https://images.example/concurrent"))));
  assert.equal(requests.get("/concurrent"), 1, "Concurrent checks should share one request");

  for (const [path, ok, reason] of [
    ["/huge", false, "not an image"], ["/error", false, "HTTP 503"], ["/html", false, "not an image"],
  ] as const) {
    const check = await within(checker.check(`https://images.example${path}`));
    assert.equal(check.ok, ok, path);
    assert.equal(check.reason, reason, path);
  }
  const timeout = await within(checker.check("https://images.example/timeout"));
  assert.equal(timeout.reason, "Resource probe timed out");

  clock += 101;
  await checker.check("https://images.example/head");
  assert.equal(requests.get("/head"), 3, "TTL expiry should force another check");
  await checker.check("https://images.example/one");
  await checker.check("https://images.example/two");
  await checker.check("https://images.example/three");
  assert.equal(checker.size(), 3, "Image verdict cache exceeded its capacity");
  checker.clear();
  assert.equal(checker.size(), 0, "Clearing image verdicts left cache entries");
  console.log("PASS image audit: bounded verdict cache, invalidation, TTL/LRU and concurrent deduplication");
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
