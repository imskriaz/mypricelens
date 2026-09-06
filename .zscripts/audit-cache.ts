import assert from 'node:assert/strict';
import { createTtlCache } from '../src/lib/cache';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function main() {
  let time = 0;
  const cache = createTtlCache(2, () => time);
  let loads = 0;
  const pending = deferred<number>();
  const burst = Array.from({ length: 100 }, () => cache.get('a', () => { loads++; return pending.promise; }, 10));
  await Promise.resolve();
  assert.equal(loads, 1);
  pending.resolve(7);
  assert.deepEqual(await Promise.all(burst), Array(100).fill(7));
  time = 9;
  assert.equal(await cache.get('a', async () => 8), 7);
  time = 10;
  assert.equal(await cache.get('a', async () => 8, 10), 8);
  await cache.get('b', async () => 2, 10);
  await cache.get('a', async () => 0);
  await cache.get('c', async () => 3, 10);
  assert.equal(cache.size, 2);
  assert.equal(await cache.get('b', async () => 4, 10), 4, 'least recently used entry evicted');
  time = 20;
  cache.sweep();
  assert.equal(cache.size, 0, 'expired entries released without a read');

  for (const rejectOld of [false, true]) {
    const old = deferred<number>();
    const newer = deferred<number>();
    const stale = cache.get('race', () => old.promise);
    const staleResult = stale.catch(() => -1);
    await Promise.resolve();
    cache.invalidatePrefix('race');
    const fresh = cache.get('race', () => newer.promise);
    await Promise.resolve();
    if (rejectOld) old.reject(new Error('old request failed'));
    else old.resolve(1);
    await staleResult;
    const follower = cache.get('race', async () => 99);
    newer.resolve(2);
    assert.deepEqual(await Promise.all([fresh, follower]), [2, 2], 'old completion cannot replace/delete new work');
    assert.equal(await cache.get('race', async () => 99), 2);
    cache.invalidatePrefix('');
  }
  await assert.rejects(cache.get('error', async () => { throw new Error('failure'); }));
  assert.equal(await cache.get('error', async () => 1), 1, 'rejected loads are retryable');
  await assert.rejects(cache.get('sync-error', () => { throw new Error('sync'); }));
  const evicted = deferred<number>();
  const oldLoad = cache.get('evicted', () => evicted.promise);
  await cache.get('x', async () => 1);
  await cache.get('y', async () => 2);
  evicted.resolve(9);
  await oldLoad;
  assert.equal(cache.size, 2);
  assert.equal(await cache.get('evicted', async () => 10), 10, 'evicted in-flight work cannot repopulate');
  await cache.get('zero', async () => 1, 0);
  assert.equal(await cache.get('zero', async () => 2, 0), 2);
  console.log('Cache audit passed: 100-way deduplication, TTL, LRU capacity, expiry cleanup, invalidation races, rejection retry, pending eviction.');
}
main().catch(() => { console.error('Cache audit failed'); process.exitCode = 1; });
