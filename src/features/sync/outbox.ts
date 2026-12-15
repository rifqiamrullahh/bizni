import type { CheckoutRequestInput, CheckoutResult } from "@/features/sales/schemas";
import { classifyFailure, nextRetryDelay } from "./backoff";
import type { BizniDB, OutboxEntry } from "./db";

export interface SubmitResponse {
  ok: boolean;
  status: number | null;
  result?: CheckoutResult;
  errorMessage?: string;
  errorCode?: string;
}

export type SaleSubmitter = (tenantId: string, payload: CheckoutRequestInput) => Promise<SubmitResponse>;

/** Default submitter: POST /api/sales with Idempotency-Key = clientTxId. */
export function httpSubmitter(fetchImpl: typeof fetch = fetch, timeoutMs = 15_000): SaleSubmitter {
  return async (tenantId, payload) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Tenant-Id": tenantId, "Idempotency-Key": payload.clientTxId },
        body: JSON.stringify(payload),
        signal: controller.signal,
        credentials: "same-origin",
      });
      const body = (await res.json().catch(() => null)) as { data?: CheckoutResult; error?: { code: string; message: string } } | null;
      if (res.ok && body?.data) return { ok: true, status: res.status, result: body.data };
      return { ok: false, status: res.status, errorMessage: body?.error?.message ?? `HTTP ${res.status}`, errorCode: body?.error?.code };
    } catch (error) {
      return { ok: false, status: null, errorMessage: error instanceof Error ? error.message : "Jaringan tidak tersedia" };
    } finally {
      clearTimeout(timer);
    }
  };
}

export async function enqueueSale(
  db: BizniDB,
  tenantId: string,
  payload: CheckoutRequestInput,
  summary: OutboxEntry["summary"],
  now = Date.now(),
): Promise<OutboxEntry> {
  const entry: OutboxEntry = {
    id: payload.clientTxId,
    tenantId,
    kind: "sale",
    payload,
    status: "pending",
    attempts: 0,
    nextAttemptAt: now,
    lastError: null,
    createdAt: now,
    syncedAt: null,
    result: null,
    summary,
  };
  // put() keyed by clientTxId: enqueuing twice never duplicates.
  await db.outbox.put(entry);
  return entry;
}

export interface FlushReport {
  synced: number;
  failed: number;
  retried: number;
  /** Entries left queued because the subscription is inactive. */
  blocked: number;
  authRequired: boolean;
}

let flushing: Promise<FlushReport> | null = null;

function parseOutboxLease(value: string | number | undefined): { owner?: string; expiresAt?: number } | undefined {
  if (typeof value !== "string") return undefined;
  try {
    return JSON.parse(value) as { owner?: string; expiresAt?: number };
  } catch {
    return undefined;
  }
}

/**
 * Sends due outbox entries one by one (in creation order). Concurrent calls
 * within a tab share the same run; across tabs we use the Web Locks API.
 * Because every request carries the same clientTxId, a retry after a lost
 * response is answered with the ALREADY committed sale (duplicate: true).
 */
export function flushOutbox(db: BizniDB, submit: SaleSubmitter, now: () => number = Date.now): Promise<FlushReport> {
  if (flushing) return flushing;
  const run = async (renewLock?: () => Promise<boolean>): Promise<FlushReport> => {
    const report: FlushReport = { synced: 0, failed: 0, retried: 0, blocked: 0, authRequired: false };
    // Recover entries stuck in "syncing" (tab closed mid-request)
    await db.outbox.where("status").equals("syncing").modify({ status: "pending" });
    const due = (await db.outbox.where("status").equals("pending").toArray())
      .filter((e) => e.nextAttemptAt <= now())
      .sort((a, b) => a.createdAt - b.createdAt);

    for (const entry of due) {
      if (renewLock && !(await renewLock())) break;
      await db.outbox.update(entry.id, { status: "syncing" });
      const response = await submit(entry.tenantId, entry.payload);
      if (response.ok && response.result) {
        await db.outbox.update(entry.id, { status: "synced", syncedAt: now(), result: response.result, lastError: null, attempts: entry.attempts + 1 });
        report.synced++;
        continue;
      }
      const kind = classifyFailure(response.status, response.errorCode);
      if (kind === "blocked") {
        // Do not mark failed and do not keep hammering the server. The entry
        // stays pending so a later mount/reconnect flushes it after renewal.
        await db.outbox.update(entry.id, {
          status: "pending",
          attempts: entry.attempts + 1,
          nextAttemptAt: now(),
          lastError: response.errorMessage ?? "Langganan tidak aktif",
        });
        report.blocked++;
        break;
      }
      if (kind === "permanent") {
        await db.outbox.update(entry.id, { status: "failed", lastError: response.errorMessage ?? "Ditolak server", attempts: entry.attempts + 1 });
        report.failed++;
        continue;
      }
      const attempts = entry.attempts + 1;
      await db.outbox.update(entry.id, {
        status: "pending",
        attempts,
        nextAttemptAt: now() + nextRetryDelay(attempts),
        lastError: response.errorMessage ?? "Gagal terhubung",
      });
      report.retried++;
      if (kind === "auth") {
        report.authRequired = true;
        break; // session expired: stop until user logs in again
      }
      if (response.status === null) break; // offline: don't hammer remaining entries
    }
    return report;
  };

  const locked = async () => {
    if (typeof navigator !== "undefined" && "locks" in navigator && navigator.locks) {
      return navigator.locks.request("kasirpro-outbox", () => run());
    }

    // IndexedDB read/write transactions serialize across tabs even where the
    // Web Locks API is unavailable. The lease is renewed before each request.
    const lockKey = "outbox-sync-lock";
    const owner =
      globalThis.crypto?.randomUUID?.() ??
      `${now()}-${Math.random().toString(36).slice(2)}`;
    const leaseMs = 120_000;
    const acquired = await db.transaction("rw", db.meta, async () => {
      const current = await db.meta.get(lockKey);
      const lease = parseOutboxLease(current?.value);
      if (lease?.expiresAt && lease.expiresAt > now()) return false;
      await db.meta.put({ key: lockKey, value: JSON.stringify({ owner, expiresAt: now() + leaseMs }) });
      return true;
    });

    if (!acquired) {
      return { synced: 0, failed: 0, retried: 0, blocked: 0, authRequired: false };
    }

    const renewLock = () =>
      db.transaction("rw", db.meta, async () => {
        const current = await db.meta.get(lockKey);
        const lease = parseOutboxLease(current?.value);
        if (lease?.owner !== owner) return false;
        await db.meta.put({ key: lockKey, value: JSON.stringify({ owner, expiresAt: now() + leaseMs }) });
        return true;
      });

    try {
      return await run(renewLock);
    } finally {
      await db.transaction("rw", db.meta, async () => {
        const current = await db.meta.get(lockKey);
        const lease = parseOutboxLease(current?.value);
        if (lease?.owner === owner) await db.meta.delete(lockKey);
      });
    }
  };
  flushing = locked().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Re-queue a failed entry after the user corrected the cause. */
export async function retryFailed(db: BizniDB, id: string): Promise<void> {
  await db.outbox.update(id, { status: "pending", nextAttemptAt: Date.now(), lastError: null });
}

/** Remove synced entries older than N days to keep storage small. */
export async function pruneSynced(db: BizniDB, olderThanMs = 7 * 24 * 3600_000, now = Date.now()): Promise<number> {
  return db.outbox
    .where("status")
    .equals("synced")
    .filter((e) => (e.syncedAt ?? 0) < now - olderThanMs)
    .delete();
}

/** Units of each variant sold on this device but not yet confirmed by the server. */
export async function pendingStockDeltas(db: BizniDB, tenantId: string, branchId: string): Promise<Map<string, number>> {
  const entries = await db.outbox
    .where("tenantId")
    .equals(tenantId)
    .filter((e) => e.status !== "synced" && e.payload.branchId === branchId)
    .toArray();
  const deltas = new Map<string, number>();
  for (const e of entries) {
    for (const line of e.payload.lines) {
      deltas.set(line.variantId, (deltas.get(line.variantId) ?? 0) + line.quantity);
    }
  }
  return deltas;
}
