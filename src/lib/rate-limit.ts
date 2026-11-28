import { HttpError } from "@/lib/utils/http";

/**
 * Fixed-window rate limiter.
 *
 * Default store is in-memory (per server instance) which protects against
 * bursts on a single instance. For multi-instance deployments plug a shared
 * store (e.g. Upstash Redis) by implementing RateLimitStore.
 */
export interface RateLimitStore {
  increment(key: string, windowMs: number): Promise<{ count: number; resetAt: number }>;
}

class MemoryStore implements RateLimitStore {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  async increment(key: string, windowMs: number) {
    const now = Date.now();
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      this.hits.set(key, fresh);
      if (this.hits.size > 10_000) {
        for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
      }
      return fresh;
    }
    entry.count += 1;
    return entry;
  }
}

let store: RateLimitStore = new MemoryStore();

export function setRateLimitStore(custom: RateLimitStore): void {
  store = custom;
}

export async function rateLimit(key: string, limit: number, windowMs: number): Promise<void> {
  const { count, resetAt } = await store.increment(key, windowMs);
  if (count > limit) {
    throw new HttpError(429, "rate_limited", "Terlalu banyak permintaan, coba lagi sebentar", {
      retryAfterSeconds: Math.ceil((resetAt - Date.now()) / 1000),
    });
  }
}
