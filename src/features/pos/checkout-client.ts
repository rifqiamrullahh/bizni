"use client";
import type { CheckoutRequestInput, CheckoutResult } from "@/features/sales/schemas";
import { getMeta, setMeta, type BizniDB } from "@/features/sync/db";
import { enqueueSale, httpSubmitter, type SaleSubmitter } from "@/features/sync/outbox";
import { classifyFailure, nextRetryDelay } from "@/features/sync/backoff";

export type SubmitOutcome =
  | { kind: "online"; result: CheckoutResult }
  | { kind: "offline"; tempNumber: string; reason: string; blocked?: boolean };

export class CheckoutRejectedError extends Error {
  constructor(
    message: string,
    public readonly code: string | undefined,
  ) {
    super(message);
    this.name = "CheckoutRejectedError";
  }
}

async function nextTempNumber(db: BizniDB, deviceId: string): Promise<string> {
  const current = Number((await getMeta(db, "offlineSeq")) ?? 0) + 1;
  await setMeta(db, "offlineSeq", current);
  return `OFF-${deviceId.slice(4, 10).toUpperCase()}-${String(current).padStart(5, "0")}`;
}

/**
 * Outbox-first checkout:
 *  1. persist the sale locally (crash/offline safe) under its clientTxId
 *  2. try to commit online right away
 *  3. network/server trouble => keep it queued as an OFFLINE sale; the
 *     sync engine replays it with the SAME clientTxId (server dedupes)
 *  4. a business rejection (4xx) => remove it and show the reason
 */
export async function submitSale(
  db: BizniDB,
  params: { tenantId: string; deviceId: string; payload: CheckoutRequestInput; grandTotal: number; itemCount: number },
  submit: SaleSubmitter = httpSubmitter(),
): Promise<SubmitOutcome> {
  const tempNumber = await nextTempNumber(db, params.deviceId);
  const offlinePayload: CheckoutRequestInput = { ...params.payload, source: "offline" };
  await enqueueSale(db, params.tenantId, { ...params.payload, source: "online" }, { grandTotal: params.grandTotal, itemCount: params.itemCount, tempNumber });

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    await db.outbox.update(params.payload.clientTxId, { payload: offlinePayload });
    return { kind: "offline", tempNumber, reason: "Perangkat offline" };
  }

  await db.outbox.update(params.payload.clientTxId, { status: "syncing", syncStartedAt: Date.now() });
  const response = await submit(params.tenantId, { ...params.payload, source: "online" });
  if (response.ok && response.result) {
    await db.outbox.update(params.payload.clientTxId, { status: "synced", syncedAt: Date.now(), syncStartedAt: null, result: response.result, attempts: 1 });
    return { kind: "online", result: response.result };
  }
  const failure = classifyFailure(response.status, response.errorCode);
  if (failure === "blocked") {
    // The sale is real and already paid at the counter; only the server gate
    // refused it. Keep it queued (never delete) so renewal can flush it.
    await db.outbox.update(params.payload.clientTxId, {
      status: "pending",
      syncStartedAt: null,
      payload: offlinePayload,
      attempts: 1,
      nextAttemptAt: Date.now(),
      lastError: response.errorMessage ?? "Langganan tidak aktif",
    });
    return { kind: "offline", tempNumber, reason: "Langganan tidak aktif", blocked: true };
  }
  if (failure === "permanent") {
    await db.outbox.delete(params.payload.clientTxId);
    throw new CheckoutRejectedError(response.errorMessage ?? "Transaksi ditolak server", response.errorCode);
  }
  // The request may or may not have reached the server; replaying with the same
  // clientTxId is safe either way.
  await db.outbox.update(params.payload.clientTxId, {
    status: "pending",
    syncStartedAt: null,
    payload: offlinePayload,
    attempts: 1,
    nextAttemptAt: Date.now() + nextRetryDelay(1),
    lastError: response.errorMessage ?? "Gagal terhubung",
  });
  return { kind: "offline", tempNumber, reason: failure === "auth" ? "Sesi login berakhir" : (response.errorMessage ?? "Server tidak dapat dihubungi") };
}
