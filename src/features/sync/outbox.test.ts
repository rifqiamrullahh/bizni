import { beforeEach, describe, expect, it } from "vitest";
import { BizniDB } from "./db";
import { enqueueSale, flushOutbox, pendingStockDeltas, type SaleSubmitter } from "./outbox";
import { classifyFailure, nextRetryDelay } from "./backoff";
import type { CheckoutRequestInput } from "@/features/sales/schemas";

const TENANT = "00000000-0000-0000-0000-000000000001";
function payload(id: string): CheckoutRequestInput {
  return {
    clientTxId: id,
    branchId: "00000000-0000-0000-0000-0000000000b1",
    lines: [{ variantId: "00000000-0000-0000-0000-0000000000f1", quantity: 2 }],
    payments: [],
    source: "offline",
  };
}

let db: BizniDB;
beforeEach(async () => {
  db = new BizniDB(`test-${Math.random()}`);
  await db.open();
});

describe("backoff", () => {
  it("grows exponentially and is capped", () => {
    const mid = () => 0.5;
    expect(nextRetryDelay(1, { random: mid })).toBe(3_000);
    expect(nextRetryDelay(3, { random: mid })).toBe(12_000);
    expect(nextRetryDelay(30, { random: mid })).toBe(225_000);
  });
  it("classifies failures", () => {
    expect(classifyFailure(null)).toBe("retry");
    expect(classifyFailure(503)).toBe("retry");
    expect(classifyFailure(429)).toBe("retry");
    expect(classifyFailure(401)).toBe("auth");
    expect(classifyFailure(402, "subscription_inactive")).toBe("blocked");
    expect(classifyFailure(422)).toBe("permanent");
  });
});

describe("outbox", () => {
  it("enqueue is idempotent by clientTxId", async () => {
    const id = crypto.randomUUID();
    await enqueueSale(db, TENANT, payload(id), { grandTotal: 1, itemCount: 1, tempNumber: "T1" });
    await enqueueSale(db, TENANT, payload(id), { grandTotal: 1, itemCount: 1, tempNumber: "T1" });
    expect(await db.outbox.count()).toBe(1);
  });

  it("retries with the SAME idempotency key and never double-submits after success", async () => {
    const id = crypto.randomUUID();
    await enqueueSale(db, TENANT, payload(id), { grandTotal: 1, itemCount: 1, tempNumber: "T1" });
    const seen: string[] = [];
    let call = 0;
    const submit: SaleSubmitter = async (_t, p) => {
      seen.push(p.clientTxId);
      call++;
      if (call === 1) return { ok: false, status: null, errorMessage: "offline" };
      return { ok: true, status: 201, result: { saleId: "s1", invoiceNumber: "INV-1", duplicate: call > 2, needsReview: false, reviewReason: null, grandTotal: 1, changeAmount: 0, dueAmount: 0 } };
    };
    let clock = Date.now();
    const now = () => clock;
    let report = await flushOutbox(db, submit, now);
    expect(report.retried).toBe(1);
    expect((await db.outbox.get(id))!.status).toBe("pending");

    // not yet due -> nothing sent
    report = await flushOutbox(db, submit, now);
    expect(seen).toHaveLength(1);

    clock += 10 * 60_000;
    report = await flushOutbox(db, submit, now);
    expect(report.synced).toBe(1);
    expect(seen).toEqual([id, id]);
    expect((await db.outbox.get(id))!.result?.invoiceNumber).toBe("INV-1");

    // further flushes do nothing
    await flushOutbox(db, submit, now);
    expect(seen).toHaveLength(2);
  });

  it("marks validation errors as failed (no infinite retry)", async () => {
    const id = crypto.randomUUID();
    await enqueueSale(db, TENANT, payload(id), { grandTotal: 1, itemCount: 1, tempNumber: "T1" });
    const report = await flushOutbox(db, async () => ({ ok: false, status: 422, errorMessage: "invalid" }));
    expect(report.failed).toBe(1);
    expect((await db.outbox.get(id))!.status).toBe("failed");
  });

  it("keeps subscription-blocked entries pending and stops the run", async () => {
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    for (const id of ids) {
      await enqueueSale(db, TENANT, payload(id), { grandTotal: 1, itemCount: 1, tempNumber: "T1" });
    }
    let calls = 0;
    const blocked: SaleSubmitter = async () => {
      calls += 1;
      return {
        ok: false,
        status: 402,
        errorCode: "subscription_inactive",
        errorMessage: "Langganan tidak aktif",
      };
    };

    const report = await flushOutbox(db, blocked);

    expect(calls).toBe(1); // remaining entries are not sent while inactive
    expect(report.blocked).toBe(1);
    expect(report.failed).toBe(0);
    for (const id of ids) {
      expect((await db.outbox.get(id))!.status).toBe("pending");
    }
  });

  it("flushes blocked entries automatically after renewal", async () => {
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    for (const id of ids) {
      await enqueueSale(db, TENANT, payload(id), { grandTotal: 1, itemCount: 1, tempNumber: "T1" });
    }
    await flushOutbox(db, async () => ({
      ok: false,
      status: 402,
      errorCode: "subscription_inactive",
      errorMessage: "Langganan tidak aktif",
    }));

    const report = await flushOutbox(db, async () => ({
      ok: true,
      status: 201,
      result: { saleId: "s", invoiceNumber: "I", duplicate: false, needsReview: false, reviewReason: null, grandTotal: 1, changeAmount: 0, dueAmount: 0 },
    }));

    expect(report.synced).toBe(2);
    for (const id of ids) {
      expect((await db.outbox.get(id))!.status).toBe("synced");
    }
  });

  it("concurrent flushes share one run", async () => {
    const id = crypto.randomUUID();
    await enqueueSale(db, TENANT, payload(id), { grandTotal: 1, itemCount: 1, tempNumber: "T1" });
    let calls = 0;
    const submit: SaleSubmitter = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 10));
      return { ok: true, status: 201, result: { saleId: "s", invoiceNumber: "I", duplicate: false, needsReview: false, reviewReason: null, grandTotal: 1, changeAmount: 0, dueAmount: 0 } };
    };
    await Promise.all([flushOutbox(db, submit), flushOutbox(db, submit), flushOutbox(db, submit)]);
    expect(calls).toBe(1);
  });

  it("computes pending stock deltas only for the requested branch", async () => {
    const branchA = "00000000-0000-0000-0000-0000000000b1";
    const branchB = "00000000-0000-0000-0000-0000000000b2";
    await enqueueSale(db, TENANT, payload(crypto.randomUUID()), { grandTotal: 1, itemCount: 1, tempNumber: "T1" });
    const otherBranch = { ...payload(crypto.randomUUID()), branchId: branchB };
    await enqueueSale(db, TENANT, otherBranch, { grandTotal: 1, itemCount: 1, tempNumber: "T2" });
    const deltasA = await pendingStockDeltas(db, TENANT, branchA);
    const deltasB = await pendingStockDeltas(db, TENANT, branchB);
    expect(deltasA.get("00000000-0000-0000-0000-0000000000f1")).toBe(2);
    expect(deltasB.get("00000000-0000-0000-0000-0000000000f1")).toBe(2);
  });
});
