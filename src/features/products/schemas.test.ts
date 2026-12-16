import { describe, expect, it } from "vitest";
import { productSchema, toSaveProductPayload } from "./schemas";

const variant = { sku: "BTK-01", name: "", costPrice: 100, sellPrice: 150, wholesalePrice: null, wholesaleMinQty: null, memberPrice: null, barcode: null };

describe("productSchema", () => {
  it("accepts a simple product", () => {
    expect(productSchema.safeParse({ name: "Batik", variants: [variant] }).success).toBe(true);
  });
  it("defaults omitted optional variant fields", () => {
    const parsed = productSchema.parse({ name: "Batik", variants: [{ sku: "BTK-02", costPrice: 100, sellPrice: 150 }] });
    expect(parsed.variants[0]).toMatchObject({ name: "", wholesalePrice: null, wholesaleMinQty: null, memberPrice: null, barcode: null });
  });
  it("rejects duplicate SKUs and invalid barcodes", () => {
    const r = productSchema.safeParse({ name: "Batik", variants: [variant, { ...variant, barcode: "4006381333932", barcodeFormat: "EAN13" }] });
    expect(r.success).toBe(false);
    const messages = r.success ? [] : r.error.issues.map((i) => i.message);
    expect(messages).toContain("SKU duplikat");
    expect(messages.some((m) => m.includes("Check digit"))).toBe(true);
  });
  it("requires wholesale price and qty together", () => {
    expect(productSchema.safeParse({ name: "A", variants: [{ ...variant, wholesalePrice: 120 }] }).success).toBe(false);
  });
  it("rejects fractional rupiah", () => {
    expect(productSchema.safeParse({ name: "A", variants: [{ ...variant, sellPrice: 10.5 }] }).success).toBe(false);
  });
  it("maps to RPC payload", () => {
    const data = productSchema.parse({ name: "Batik", variants: [variant] });
    const payload = toSaveProductPayload("t1", data);
    expect(payload.variants[0]).toMatchObject({ sku: "BTK-01", sell_price: 150, barcode_format: "CODE128" });
  });
});
