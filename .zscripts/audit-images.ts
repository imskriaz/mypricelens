import assert from "node:assert/strict";
import { createServer } from "node:http";
import { checkImageSrc, clearImageVerdicts } from "../src/lib/images";

async function within<T>(promise: Promise<T>, ms = 2000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Image audit exceeded ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const requests = new Map<string, number>();
  const closedBodies = new Map<string, Promise<void>>();
  const sentBytes = new Map<string, number>();
  const ranges = new Map<string, string | undefined>();
  const server = createServer((req, res) => {
    const path = req.url ?? "/";
    const key = `${req.method} ${path}`;
    requests.set(key, (requests.get(key) ?? 0) + 1);
    if (path === "/timeout") return;

    if (req.method === "HEAD") {
      if (path === "/head" || path === "/concurrent") {
        const send = () => res.writeHead(200, { "content-type": "image/png", "content-length": "123" }).end();
        if (path === "/concurrent") setTimeout(send, 30);
        else send();
      } else {
        res.writeHead(405).end();
      }
      return;
    }

    ranges.set(path, req.headers.range);
    const headers: Record<string, string> = {};
    if (path !== "/missing-type") headers["content-type"] = path === "/html" ? "text/html" : "image/png";
    if (path === "/huge") headers["content-length"] = String(100 * 1024 * 1024);
    res.writeHead(path === "/error" ? 503 : 200, headers);
    res.flushHeaders();
    // Deliberately ignore Range and leave every body open forever. The caller
    // must terminate these streams after inspecting headers, including errors.
    const interval = setInterval(() => {
      sentBytes.set(path, (sentBytes.get(path) ?? 0) + 4096);
      res.write(Buffer.alloc(4096));
    }, 5);
    closedBodies.set(path, new Promise<void>((resolve) => {
      res.on("close", () => {
        clearInterval(interval);
        resolve();
      });
    }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  clearImageVerdicts();
  try {
    assert.equal((await checkImageSrc("file:///bad.png")).reason, "invalid URL");
    assert.deepEqual(await within(checkImageSrc(`${base}/head`)), {
      ok: true, status: 200, contentType: "image/png", bytes: 123, reason: "HEAD",
    });
    await checkImageSrc(`${base}/head`);
    assert.equal(requests.get("HEAD /head"), 1, "Cached verdict should avoid network requests");
    await checkImageSrc(`${base}/head`, { fresh: true });
    assert.equal(requests.get("HEAD /head"), 2, "Fresh checks should replace the cached verdict");
    assert.equal(requests.get("GET /head"), undefined, "Successful HEAD must not trigger GET");

    await within(Promise.all(Array.from({ length: 20 }, () => checkImageSrc(`${base}/concurrent`))));
    assert.equal(requests.get("HEAD /concurrent"), 1, "Concurrent checks should share one request");

    for (const [path, ok, reason] of [
      ["/stream", true, "GET"],
      ["/huge", false, "too large"],
      ["/error", false, "HTTP 503"],
      ["/html", false, "content-type text/html"],
      ["/missing-type", true, "GET"],
    ] as const) {
      const check = await within(checkImageSrc(`${base}${path}`));
      assert.equal(check.ok, ok, path);
      assert.equal(check.reason, reason, path);
      assert.equal(ranges.get(path), "bytes=0-2047", "GET should retain the Range hint");
      const closed = closedBodies.get(path);
      assert(closed, `Expected GET body for ${path}`);
      await within(closed);
      assert((sentBytes.get(path) ?? 0) < 1024 * 1024, `Unexpected body consumption for ${path}`);
    }

    // Both HEAD and GET have independent six-second header deadlines.
    const timeout = await within(checkImageSrc(`${base}/timeout`), 14000);
    assert.equal(timeout.reason, "unreachable / timeout");
    clearImageVerdicts();
    await checkImageSrc(`${base}/head`);
    assert.equal(requests.get("HEAD /head"), 3, "Clearing verdicts should force a new check");
    console.log("PASS image audit: bounded header checks, hanging/oversize/error body cancellation, deadlines, cache reuse, fresh checks, concurrent deduplication");
  } finally {
    clearImageVerdicts();
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
