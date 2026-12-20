/** Transient failures only: bounded, expiring and scoped to the active account. */
export function createThumbnailFailureCache({ now = Date.now, ttlMs = 30_000, capacity = 256 } = {}) {
  let owner: string | null = null;
  const entries = new Map<string, number>();
  return {
    ttlMs,
    setScope(scope: string | null) { if (scope !== owner) { entries.clear(); owner = scope; } },
    has(scope: string | null, key: string) {
      if (scope !== owner) return false;
      const expiry = entries.get(key);
      if (expiry === undefined) return false;
      if (expiry > now()) return true;
      entries.delete(key);
      return false;
    },
    record(scope: string | null, key: string) {
      if (scope !== owner || !key) return;
      const time = now();
      for (const [stored, expiry] of entries) if (expiry <= time) entries.delete(stored);
      entries.delete(key);
      entries.set(key, time + ttlMs);
      while (entries.size > capacity) entries.delete(entries.keys().next().value!);
    },
    remove(scope: string | null, key: string) { if (scope === owner) entries.delete(key); },
    clear() { entries.clear(); },
  };
}
export const thumbnailFailures = createThumbnailFailureCache();
