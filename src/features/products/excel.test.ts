import { describe, expect, it } from "vitest";
import { parseImportRows } from "./excel";

describe("parseImportRows", () => {
  it("groups variants by product name and parses prices", () => {
    const { products, errors } = parseImportRows([
      { product: "Kaos", variant: "S", sku: "K-S", sellPrice: "50.000", costPrice: 30000, category: "Pakaian" },
      { product: "kaos", variant: "M", sku: "K-M", sellPrice: 50000 },
      { product: "Kopi", sku: "KP-1", sellPrice: 15000, barcode: "4006381333931", barcodeFormat: "EAN-13" },
      {},
    ]);
    expect(errors).toEqual([]);
    expect(products).toHaveLength(2);
    expect(products[0]!.data.variants.map((v) => v.sku)).toEqual(["K-S", "K-M"]);
    expect(products[0]!.data.variants[0]!.sellPrice).toBe(50000);
    expect(products[0]!.categoryName).toBe("Pakaian");
    expect(products[1]!.data.variants[0]!.barcodeFormat).toBe("EAN13");
  });
  it("reports row errors", () => {
    const { products, errors } = parseImportRows([
      { sku: "X" },
      { product: "Rusak", sku: "R-1", sellPrice: "abc" },
      { product: "Barcode salah", sku: "B-1", sellPrice: 1000, barcode: "4006381333932", barcodeFormat: "EAN13" },
    ]);
    expect(products).toHaveLength(0);
    expect(errors.map((e) => e.row)).toEqual([2, 3, 4]);
  });
});
