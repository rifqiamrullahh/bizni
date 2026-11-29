import { describe, expect, it } from "vitest";
import { cartReducer, emptyCart, posCartSchema } from "./cart";

describe("cartReducer", () => {
  it("adds and merges lines (scan same barcode twice)", () => {
    let s = cartReducer(emptyCart, { type: "add", variantId: "a" });
    s = cartReducer(s, { type: "add", variantId: "b" });
    s = cartReducer(s, { type: "add", variantId: "a" });
    expect(s.lines).toEqual([
      { variantId: "b", quantity: 1, discount: null },
      { variantId: "a", quantity: 2, discount: null },
    ]);
  });
  it("increments, decrements and removes at zero", () => {
    let s = cartReducer(emptyCart, { type: "add", variantId: "a" });
    s = cartReducer(s, { type: "increment", variantId: "a", delta: 1 });
    expect(s.lines[0]!.quantity).toBe(2);
    s = cartReducer(s, { type: "increment", variantId: "a", delta: -2 });
    expect(s.lines).toHaveLength(0);
  });
  it("rounds decimal quantities to 3 places", () => {
    const s = cartReducer(cartReducer(emptyCart, { type: "add", variantId: "beras", quantity: 0.1 }), { type: "add", variantId: "beras", quantity: 0.2 });
    expect(s.lines[0]!.quantity).toBe(0.3);
  });
  it("sets discounts, shipping, customer and clears", () => {
    let s = cartReducer(emptyCart, { type: "add", variantId: "a" });
    s = cartReducer(s, { type: "lineDiscount", variantId: "a", discount: { kind: "percent", value: 500 } });
    s = cartReducer(s, { type: "shipping", amount: 10_000.4 });
    s = cartReducer(s, { type: "customer", customerId: "c1" });
    expect(s.lines[0]!.discount).toEqual({ kind: "percent", value: 500 });
    expect(s.shippingFee).toBe(10_000);
    expect(posCartSchema.safeParse(s).success).toBe(true);
    expect(cartReducer(s, { type: "clear" })).toEqual(emptyCart);
  });
});
