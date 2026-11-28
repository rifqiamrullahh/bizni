import { describe, expect, it } from "vitest";
import { quickCashOptions, settlePayments } from "./payments";

const opts = { allowCredit: false, hasCustomer: false };

describe("settlePayments", () => {
  it("computes change for cash", () => {
    const s = settlePayments(87_500, [{ methodId: "c", type: "cash", amount: 100_000 }], opts);
    expect(s).toMatchObject({ paidAmount: 87_500, tenderedAmount: 100_000, changeAmount: 12_500, dueAmount: 0 });
  });
  it("supports mixed payment: QRIS first then cash", () => {
    const s = settlePayments(150_000, [
      { methodId: "c", type: "cash", amount: 100_000 },
      { methodId: "q", type: "qris", amount: 70_000 },
    ], opts);
    expect(s.payments.map((p) => [p.type, p.amount, p.tendered])).toEqual([
      ["qris", 70_000, 70_000],
      ["cash", 80_000, 100_000],
    ]);
    expect(s.changeAmount).toBe(20_000);
  });
  it("rejects non-cash overpayment", () => {
    expect(() => settlePayments(50_000, [{ methodId: "t", type: "transfer", amount: 60_000 }], opts)).toThrow();
  });
  it("rejects underpayment without credit", () => {
    expect(() => settlePayments(50_000, [{ methodId: "c", type: "cash", amount: 40_000 }], opts)).toThrow("kurang");
  });
  it("requires customer for credit (tempo)", () => {
    expect(() => settlePayments(50_000, [], { allowCredit: true, hasCustomer: false })).toThrow("pelanggan");
    const s = settlePayments(50_000, [{ methodId: "c", type: "cash", amount: 20_000 }], { allowCredit: true, hasCustomer: true });
    expect(s.dueAmount).toBe(30_000);
    expect(s.paidAmount).toBe(20_000);
  });
  it("rejects extra cash when already settled", () => {
    expect(() => settlePayments(10_000, [
      { methodId: "q", type: "qris", amount: 10_000 },
      { methodId: "c", type: "cash", amount: 5_000 },
    ], opts)).toThrow();
  });
  it("suggests quick cash amounts", () => {
    expect(quickCashOptions(87_500)).toEqual([87_500, 88_000, 90_000, 100_000]);
  });
});
