// Tiny shared in-memory TTL cache used by data libs (meta map, market, …).
const store = new Map<string, { data: unknown; expires: number }>();

export async function cache<T>(key: string, fn: () => Promise<T>, ttlMs = 30_000): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.data as T;
  const data = await fn();
  store.set(key, { data, expires: Date.now() + ttlMs });
  return data;
}

export function invalidateCachePrefix(prefix: string) {
  for (const key of [...store.keys()]) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}
