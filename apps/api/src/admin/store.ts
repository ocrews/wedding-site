import type { Redis } from 'ioredis';

/** Small key/value store with TTLs. Redis in production; in-memory for tests. */
export interface KvStore {
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  get(key: string): Promise<string | null>;
  /** Atomically read and delete (one-time values such as OAuth state). */
  take(key: string): Promise<string | null>;
  del(key: string): Promise<void>;
  /** Add one and return the new count; the TTL starts with the first increment. */
  incr(key: string, ttlSeconds: number): Promise<number>;
}

export function redisStore(redis: Redis): KvStore {
  return {
    async set(key, value, ttl) {
      await redis.set(key, value, 'EX', ttl);
    },
    get: (key) => redis.get(key),
    take: (key) => redis.getdel(key),
    async del(key) {
      await redis.del(key);
    },
    async incr(key, ttl) {
      const r = await redis.multi().incr(key).expire(key, ttl, 'NX').exec();
      return Number(r?.[0]?.[1] ?? 0);
    },
  };
}

export function memoryStore(now: () => number = Date.now): KvStore {
  const m = new Map<string, { v: string; exp: number }>();
  const live = (key: string) => {
    const e = m.get(key);
    if (!e) return null;
    if (e.exp <= now()) {
      m.delete(key);
      return null;
    }
    return e.v;
  };
  return {
    async set(key, v, ttl) {
      m.set(key, { v, exp: now() + ttl * 1000 });
    },
    get: async (key) => live(key),
    async take(key) {
      const v = live(key);
      m.delete(key);
      return v;
    },
    async del(key) {
      m.delete(key);
    },
    async incr(key, ttl) {
      const cur = live(key);
      const n = (cur ? Number(cur) : 0) + 1;
      const exp = cur ? m.get(key)!.exp : now() + ttl * 1000;
      m.set(key, { v: String(n), exp });
      return n;
    },
  };
}
