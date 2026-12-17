import { describe, expect, it } from "vitest";
import { computeCart, computeTax, type PricedVariant } from "./pricing";

const variant: PricedVariant = {
  variantId: "v-1",
  sellPrice: 10_000,
  memberPrice: 9_500,
  wholesalePrice: 8_500,
  wholesaleMinQty: 10,
  allowDecimal: false,
};

describe("shared pricing engine", () => {
  it("selects the lowest eligible member or wholesale price", () => {
    const member = computeCart(
      { lines: [{ variantId: "v-1", quantity: 1 }] },
      new Map([["v-1", variant]]),
      { isMember: true, tax: { enabled: false, rateBp: 0, inclusive: false } },
    );
    expect(member.grandTotal).toBe(9_500);
    expect(member.priceTier).toBe("member");

    const wholesale = computeCart(
      { lines: [{ variantId: "v-1", quantity: 10 }] },
      new Map([["v-1", variant]]),
      { isMember: true, tax: { enabled: false, rateBp: 0, inclusive: false } },
    );
    expect(wholesale.grandTotal).toBe(85_000);
    expect(wholesale.priceTier).toBe("wholesale");
  });

  it("applies line discount, transaction discount, tax and shipping in order", () => {
    const result = computeCart(
      {
        lines: [{ variantId: "v-1", quantity: 2, discount: { kind: "percent", value: 1_000 } }],
        transactionDiscount: { kind: "amount", value: 1_000 },
        shippingFee: 2_000,
      },
      new Map([["v-1", variant]]),
      { isMember: false, tax: { enabled: true, rateBp: 1_100, inclusive: false } },
    );
    expect(result.subtotal).toBe(20_000);
    expect(result.itemDiscountTotal).toBe(2_000);
    expect(result.transactionDiscount).toBe(1_000);
    expect(result.taxableAmount).toBe(17_000);
    expect(result.taxAmount).toBe(1_870);
    expect(result.grandTotal).toBe(20_870);
  });

  it("rejects empty carts and fractional quantities for integer-only variants", () => {
    const variants = new Map([["v-1", variant]]);
    const ctx = { isMember: false, tax: { enabled: false, rateBp: 0, inclusive: false } };
    expect(() => computeCart({ lines: [] }, variants, ctx)).toThrow("Keranjang kosong");
    expect(() => computeCart({ lines: [{ variantId: "v-1", quantity: 1.5 }] }, variants, ctx)).toThrow();
  });

  it("extracts inclusive tax from the tax-inclusive amount", () => {
    expect(computeTax(111_000, { enabled: true, rateBp: 1_000, inclusive: true })).toBe(10_091);
  });
});
