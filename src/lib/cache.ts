// Tiny shared in-memory TTL cache used by data libs (meta map, market, …).
const store = new Map<string, { data: unknown; expires: number }>();
// Keep one in-flight loader per key so concurrent requests during a cold cache
// miss do not fan out identical database queries.
const pending = new Map<string, Promise<unknown>>();

export async function cache<T>(key: string, fn: () => Promise<T>, ttlMs = 30_000): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.data as T;

  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;

  const load = fn()
    .then((data) => {
      store.set(key, { data, expires: Date.now() + ttlMs });
      return data;
    })
    .finally(() => {
      pending.delete(key);
    });
  pending.set(key, load);
  return load;
}

export function invalidateCachePrefix(prefix: string) {
  for (const key of [...store.keys()]) {
    if (key.startsWith(prefix)) store.delete(key);
  }
  for (const key of [...pending.keys()]) {
    if (key.startsWith(prefix)) pending.delete(key);
  }
}
