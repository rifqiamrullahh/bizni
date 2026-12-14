import { beforeEach, describe, expect, it } from "vitest";
import { BizniDB } from "@/features/sync/db";
import { CheckoutRejectedError, submitSale } from "./checkout-client";
import { flushOutbox, type SaleSubmitter } from "@/features/sync/outbox";

const base = {
  tenantId: "t",
  deviceId: "dev-abcdef123456",
  grandTotal: 10_000,
  itemCount: 1,
};
const payload = () => ({
  clientTxId: crypto.randomUUID(),
  branchId: "00000000-0000-0000-0000-000000000001",
  lines: [{ variantId: "00000000-0000-0000-0000-000000000002", quantity: 1, unitPrice: 10_000 }],
  payments: [],
});
const okResult = { saleId: "s", invoiceNumber: "INV-1", duplicate: false, needsReview: false, reviewReason: null, grandTotal: 10_000, changeAmount: 0, dueAmount: 0 };

let db: BizniDB;
beforeEach(async () => {
  db = new BizniDB(`co-${Math.random()}`);
  await db.open();
});

describe("submitSale", () => {
  it("commits online and marks entry synced", async () => {
    const p = payload();
    const out = await submitSale(db, { ...base, payload: p }, async () => ({ ok: true, status: 201, result: okResult }));
    expect(out.kind).toBe("online");
    expect((await db.outbox.get(p.clientTxId))!.status).toBe("synced");
  });
  it("falls back to offline queue on network failure, as an offline sale", async () => {
    const p = payload();
    const out = await submitSale(db, { ...base, payload: p }, async () => ({ ok: false, status: null, errorMessage: "fetch failed" }));
    expect(out.kind).toBe("offline");
    const entry = (await db.outbox.get(p.clientTxId))!;
    expect(entry.status).toBe("pending");
    expect(entry.payload.source).toBe("offline");
    expect(entry.summary.tempNumber).toMatch(/^OFF-ABCDEF-\d{5}$/);
  });
  it("removes entry and throws on business rejection", async () => {
    const p = payload();
    const submit: SaleSubmitter = async () => ({ ok: false, status: 409, errorMessage: "Stok tidak cukup", errorCode: "insufficient_stock" });
    await expect(submitSale(db, { ...base, payload: p }, submit)).rejects.toBeInstanceOf(CheckoutRejectedError);
    expect(await db.outbox.get(p.clientTxId)).toBeUndefined();
  });
  it("keeps a subscription-blocked sale queued and never deletes it", async () => {
    const p = payload();
    const submit: SaleSubmitter = async () => ({
      ok: false,
      status: 402,
      errorMessage: "Langganan tidak aktif",
      errorCode: "subscription_inactive",
    });
    const out = await submitSale(db, { ...base, payload: p }, submit);
    expect(out).toMatchObject({ kind: "offline", blocked: true, reason: "Langganan tidak aktif" });

    const entry = (await db.outbox.get(p.clientTxId))!;
    expect(entry.status).toBe("pending");
    expect(entry.payload.source).toBe("offline");
    expect(entry.lastError).toContain("Langganan tidak aktif");
  });
  it("flushes a blocked sale after the subscription becomes active again", async () => {
    const p = payload();
    await submitSale(
      db,
      { ...base, payload: p },
      async () => ({ ok: false, status: 402, errorMessage: "Langganan tidak aktif", errorCode: "subscription_inactive" }),
    );

    const report = await flushOutbox(db, async () => ({ ok: true, status: 201, result: okResult }));

    expect(report.synced).toBe(1);
    expect((await db.outbox.get(p.clientTxId))!.status).toBe("synced");
  });
});
