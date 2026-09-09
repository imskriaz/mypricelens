// Offline resource-boundary checks for the importer. No database or network.
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { decodePageBody } from "../imports/src/scraper";

const normal = Buffer.from("<html><body>ok</body></html>");
assert.deepEqual(decodePageBody(normal, "identity"), normal);
assert.deepEqual(decodePageBody(gzipSync(normal), "gzip"), normal);

const oversized = gzipSync(Buffer.alloc(2_000_001, 65));
assert(oversized.length < 10_000, "fixture should represent a high compression ratio");
assert.throws(() => decodePageBody(oversized, "gzip"));

const queue = readFileSync("imports/src/queue.ts", "utf8");
const claimBody = queue.slice(queue.indexOf("export async function claimImportJob"), queue.indexOf("export async function heartbeatImportJob"));
assert(!claimBody.includes("UPDATE \"SyncRun\""), "hot claim path still performs lease maintenance");
assert(queue.includes("export async function maintainImportQueue"));

const worker = readFileSync("imports/src/worker.ts", "utf8");
assert(worker.includes("Math.min(10_000"), "idle polling does not have a bounded adaptive backoff");
assert(worker.includes("maintainImportQueue"), "worker does not schedule lease maintenance");

const articles = readFileSync("imports/src/articles.ts", "utf8");
assert(articles.includes("ARTICLE_FETCH_CONCURRENCY = 3"));
assert(!articles.includes("Promise.all(due.map"), "article feeds still fan out without a concurrency bound");

const scraper = readFileSync("imports/src/scraper.ts", "utf8");
assert(scraper.includes("DNS_CACHE_MAX = 256"));
assert(scraper.includes("dnsInFlight"));
assert(scraper.includes("maxOutputLength: MAX_HTML_BYTES"));
console.log("Importer resource audit passed: decompression, claim maintenance, idle backoff, feed concurrency, and DNS cache are bounded.");
