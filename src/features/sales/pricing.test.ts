import { describe, expect, it } from "vitest";
import { computeCart, computeTax, effectiveDiscountBp, resolveUnitPrice, type PricedVariant } from "./pricing";
import { multiplyPrice, percentOf, parseRupiahInput } from "@/lib/utils/money";

const batik: PricedVariant = {
  variantId: "v1",
  sellPrice: 250_000,
  memberPrice: 230_000,
  wholesalePrice: 200_000,
  wholesaleMinQty: 10,
  allowDecimal: false,
};
const beras: PricedVariant = { variantId: "v2", sellPrice: 13_333, allowDecimal: true };
const catalog = new Map([
  ["v1", batik],
  ["v2", beras],
]);
const noTax = { enabled: false, rateBp: 0, inclusive: false };

describe("money", () => {
  it("multiplies decimal quantities without float error", () => {
    expect(0.1 * 3).not.toBe(0.3);
    expect(multiplyPrice(10_000, 0.3)).toBe(3_000);
    expect(multiplyPrice(13_333, 1.5)).toBe(20_000); // 19999.5 -> half up
    expect(multiplyPrice(999_999_999, 1000)).toBe(999_999_999_000);
  });
  it("rounds percentages half-up", () => {
    expect(percentOf(12_345, 1_000)).toBe(1_235); // 1234.5
    expect(percentOf(12_344, 1_000)).toBe(1_234);
  });
  it("rejects more than 3 decimals and non-positive qty", () => {
    expect(() => multiplyPrice(1000, 0.0001)).toThrow();
    expect(() => multiplyPrice(1000, 0)).toThrow();
  });
  it("parses rupiah input", () => {
    expect(parseRupiahInput("Rp 12.500")).toBe(12_500);
    expect(parseRupiahInput("")).toBeNull();
  });
});

describe("resolveUnitPrice", () => {
  it("uses retail price by default", () => {
    expect(resolveUnitPrice(batik, 1, false)).toEqual({ price: 250_000, tier: "retail" });
  });
  it("uses member price for members", () => {
    expect(resolveUnitPrice(batik, 1, true)).toEqual({ price: 230_000, tier: "member" });
  });
  it("uses wholesale price once min qty reached, lowest wins", () => {
    expect(resolveUnitPrice(batik, 10, true)).toEqual({ price: 200_000, tier: "wholesale" });
    expect(resolveUnitPrice(batik, 9, false)).toEqual({ price: 250_000, tier: "retail" });
  });
  it("branch override replaces retail price", () => {
    expect(resolveUnitPrice({ ...batik, branchPrice: 240_000 }, 1, false).price).toBe(240_000);
  });
});

describe("computeCart", () => {
  it("computes item + transaction discount, shipping", () => {
    const totals = computeCart(
      {
        lines: [
          { variantId: "v1", quantity: 2, discount: { kind: "amount", value: 10_000 } },
          { variantId: "v2", quantity: 1.5 },
        ],
        transactionDiscount: { kind: "percent", value: 1_000 },
        shippingFee: 15_000,
      },
      catalog,
      { isMember: false, tax: noTax },
    );
    expect(totals.subtotal).toBe(520_000);
    expect(totals.itemDiscountTotal).toBe(10_000);
    expect(totals.transactionDiscount).toBe(51_000);
    expect(totals.taxableAmount).toBe(459_000);
    expect(totals.grandTotal).toBe(474_000);
    expect(totals.lines[0]!.lineTotal).toBe(490_000);
  });

  it("applies exclusive tax (PPN 11%) before shipping", () => {
    const totals = computeCart(
      { lines: [{ variantId: "v1", quantity: 1 }], shippingFee: 10_000 },
      catalog,
      { isMember: false, tax: { enabled: true, rateBp: 1_100, inclusive: false } },
    );
    expect(totals.taxAmount).toBe(27_500);
    expect(totals.grandTotal).toBe(287_500);
  });

  it("applies inclusive tax without changing total", () => {
    const totals = computeCart(
      { lines: [{ variantId: "v1", quantity: 1 }] },
      catalog,
      { isMember: false, tax: { enabled: true, rateBp: 1_100, inclusive: true } },
    );
    expect(totals.grandTotal).toBe(250_000);
    expect(totals.taxAmount).toBe(250_000 - 225_225);
  });

  it("caps discounts at the base amount", () => {
    const totals = computeCart(
      { lines: [{ variantId: "v1", quantity: 1, discount: { kind: "amount", value: 999_999 } }], transactionDiscount: { kind: "amount", value: 5 } },
      catalog,
      { isMember: false, tax: noTax },
    );
    expect(totals.lines[0]!.lineTotal).toBe(0);
    expect(totals.transactionDiscount).toBe(0);
    expect(totals.grandTotal).toBe(0);
  });

  it("rejects invalid input", () => {
    expect(() => computeCart({ lines: [] }, catalog, { isMember: false, tax: noTax })).toThrow("Keranjang kosong");
    expect(() => computeCart({ lines: [{ variantId: "v1", quantity: 1.5 }] }, catalog, { isMember: false, tax: noTax })).toThrow();
    expect(() => computeCart({ lines: [{ variantId: "zz", quantity: 1 }] }, catalog, { isMember: false, tax: noTax })).toThrow();
    expect(() =>
      computeCart({ lines: [{ variantId: "v1", quantity: 1, discount: { kind: "percent", value: 20_000 } }] }, catalog, { isMember: false, tax: noTax }),
    ).toThrow();
  });

  it("honours offline override price", () => {
    const totals = computeCart({ lines: [{ variantId: "v1", quantity: 1, overrideUnitPrice: 245_000 }] }, catalog, { isMember: false, tax: noTax });
    expect(totals.grandTotal).toBe(245_000);
  });

  it("reports effective discount in bp", () => {
    expect(effectiveDiscountBp({ subtotal: 100_000, itemDiscountTotal: 5_000, transactionDiscount: 10_000 })).toBe(1_500);
  });

  it("computeTax handles zero", () => {
    expect(computeTax(0, { enabled: true, rateBp: 1100, inclusive: false })).toBe(0);
  });
});
