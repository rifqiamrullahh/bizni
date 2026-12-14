import { describe, expect, it } from "vitest";
import {
  addMonthsUtc,
  manualPaymentAmount,
  nextPeriodEnd,
  normalizeWhatsAppNumber,
  paymentCode,
  paymentStatusLabel,
  transferConfirmationMessage,
  whatsAppLink,
} from "./manual-payment";

describe("manualPaymentAmount", () => {
  it("multiplies the monthly price by the selected duration", () => {
    expect(manualPaymentAmount(99_000, 1)).toBe(99_000);
    expect(manualPaymentAmount(99_000, 12)).toBe(1_188_000);
  });

  it("rejects a free plan, bad durations and overflowing totals", () => {
    expect(() => manualPaymentAmount(0, 1)).toThrow();
    expect(() => manualPaymentAmount(99_000, 0)).toThrow();
    expect(() => manualPaymentAmount(99_000, 13)).toThrow();
    expect(() => manualPaymentAmount(Number.MAX_SAFE_INTEGER, 2)).toThrow();
  });
});

describe("addMonthsUtc", () => {
  it("clamps the day for short months", () => {
    expect(addMonthsUtc("2026-01-31T04:00:00.000Z", 1)).toBe("2026-02-28T04:00:00.000Z");
    expect(addMonthsUtc("2026-03-31T04:00:00.000Z", 1)).toBe("2026-04-30T04:00:00.000Z");
  });

  it("crosses the year boundary", () => {
    expect(addMonthsUtc("2026-12-15T00:00:00.000Z", 1)).toBe("2027-01-15T00:00:00.000Z");
  });

  it("rejects invalid dates", () => {
    expect(() => addMonthsUtc("bukan-tanggal", 1)).toThrow();
  });
});

describe("nextPeriodEnd", () => {
  const now = new Date("2026-12-12T10:00:00Z");

  it("extends from the current period end when it is still in the future", () => {
    expect(nextPeriodEnd("2026-12-20T00:00:00.000Z", 1, now)).toBe("2027-01-20T00:00:00.000Z");
  });

  it("starts from now when the subscription already expired", () => {
    expect(nextPeriodEnd("2026-11-01T00:00:00.000Z", 1, now)).toBe("2027-01-12T10:00:00.000Z");
  });

  it("handles a missing period end", () => {
    expect(nextPeriodEnd(null, 3, now)).toBe("2027-03-12T10:00:00.000Z");
  });
});

describe("paymentCode", () => {
  it("builds a short code from the date and random characters", () => {
    const random = () => 0;
    expect(paymentCode(new Date("2026-12-12T00:00:00Z"), random)).toBe("BYN-261212-AAAAA");
  });

  it("avoids characters that are easy to confuse (0/O, 1/I)", () => {
    const code = paymentCode(new Date("2026-12-12T00:00:00Z"), () => 0.999);
    const suffix = code.split("-")[2]!;
    expect(suffix).not.toMatch(/[01OI]/);
    expect(suffix).toHaveLength(5);
  });
});

describe("WhatsApp helpers", () => {
  it("normalizes local and international numbers", () => {
    expect(normalizeWhatsAppNumber("0812-3456-7890")).toBe("6281234567890");
    expect(normalizeWhatsAppNumber("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizeWhatsAppNumber("81234567890")).toBe("6281234567890");
  });

  it("returns null for missing or too-short numbers", () => {
    expect(normalizeWhatsAppNumber(null)).toBeNull();
    expect(normalizeWhatsAppNumber("")).toBeNull();
    expect(normalizeWhatsAppNumber("123")).toBeNull();
  });

  it("builds an encoded wa.me link", () => {
    const link = whatsAppLink("081234567890", "Halo Bizni\nKode: BYN-1");
    expect(link).toBe("https://wa.me/6281234567890?text=Halo%20Bizni%0AKode%3A%20BYN-1");
    expect(whatsAppLink(null, "halo")).toBeNull();
  });
});

describe("payment labels and message", () => {
  it("translates payment statuses", () => {
    expect(paymentStatusLabel("pending")).toBe("Menunggu verifikasi");
    expect(paymentStatusLabel("paid")).toBe("Dibayar");
    expect(paymentStatusLabel("paid", { applied: true })).toBe("Dibayar");
    expect(paymentStatusLabel("paid", { applied: false })).toBe("Diverifikasi — menunggu aktivasi");
    expect(paymentStatusLabel("lainnya")).toBe("lainnya");
  });

  it("includes all details the operator needs", () => {
    const message = transferConfirmationMessage({
      tenantName: "Toko Harapan",
      planName: "Basic",
      months: 3,
      amount: 297_000,
      code: "BYN-261212-AAAAA",
    });
    expect(message).toContain("Toko Harapan");
    expect(message).toContain("Basic (3 bulan)");
    expect(message).toContain("297.000");
    expect(message).toContain("BYN-261212-AAAAA");
  });
});
