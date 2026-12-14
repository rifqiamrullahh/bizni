/** Exponential backoff with full jitter: base·2^attempt, capped. */
export function nextRetryDelay(attempt: number, options: { baseMs?: number; maxMs?: number; random?: () => number } = {}): number {
  const base = options.baseMs ?? 2_000;
  const max = options.maxMs ?? 5 * 60_000;
  const random = options.random ?? Math.random;
  const exp = Math.min(max, base * 2 ** Math.max(0, attempt));
  return Math.round(exp / 2 + random() * (exp / 2));
}

/**
 * HTTP status → how the outbox should treat the failure.
 *
 * `blocked` is deliberately separate from `failed`: the subscription is
 * inactive, so the server will reject every queued sale until it is renewed.
 * The entry must stay queued (never deleted) and be retried after renewal.
 */
export function classifyFailure(status: number | null, errorCode?: string): "retry" | "auth" | "blocked" | "permanent" {
  if (status === null) return "retry"; // network error / timeout
  if (status === 401) return "auth";
  if (status === 402 && errorCode === "subscription_inactive") return "blocked";
  if (status === 408 || status === 425 || status === 429 || status >= 500) return "retry";
  return "permanent";
}
