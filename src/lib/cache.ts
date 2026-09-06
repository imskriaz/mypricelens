// Process-local, bounded TTL cache. Entries include in-flight work so eviction
// and write invalidation also fence off loaders that finish after a write.
export function createTtlCache(maxEntries = 128, now: () => number = Date.now) {
  if (!Number.isInteger(maxEntries) || maxEntries < 1) throw new Error("Invalid cache capacity");
  type Entry = { promise: Promise<unknown>; expires: number };
  const entries = new Map<string, Entry>();

  function sweep() {
    const time = now();
    for (const [key, entry] of entries) {
      if (entry.expires <= time) entries.delete(key);
    }
  }

  function get<T>(key: string, fn: () => Promise<T>, ttlMs = 30_000): Promise<T> {
    sweep();
    const hit = entries.get(key);
    if (hit) {
      // Refresh recency without extending freshness.
      entries.delete(key);
      entries.set(key, hit);
      return hit.promise as Promise<T>;
    }
    while (entries.size >= maxEntries) entries.delete(entries.keys().next().value!);
    const entry: Entry = { promise: Promise.resolve(), expires: Infinity };
    entry.promise = Promise.resolve().then(fn).then((data) => {
      if (entries.get(key) === entry) {
        if (ttlMs > 0) entry.expires = now() + ttlMs;
        else entries.delete(key);
      }
      return data;
    }, (error: unknown) => {
      if (entries.get(key) === entry) entries.delete(key);
      throw error;
    });
    entries.set(key, entry);
    return entry.promise as Promise<T>;
  }

  function invalidatePrefix(prefix: string) {
    for (const key of entries.keys()) {
      if (key.startsWith(prefix)) entries.delete(key);
    }
  }

  return { get, invalidatePrefix, sweep, get size() { return entries.size; } };
}

const shared = createTtlCache();
// Reclaim idle expired values as well as expiring them on the next read.
// One unreferenced timer does not prevent scripts or the server from exiting.
setInterval(shared.sweep, 30_000).unref();
export const cache = shared.get;
export const invalidateCachePrefix = shared.invalidatePrefix;
