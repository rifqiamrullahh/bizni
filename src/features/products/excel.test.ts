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

import ExcelJS from "exceljs";

describe("ExcelJS workbook compatibility", () => {
  it("writes and reads an XLSX workbook with product rows", async () => {
    const source = new ExcelJS.Workbook();
    const sheet = source.addWorksheet("Produk");
    sheet.columns = [{ key: "sku", header: "SKU" }, { key: "price", header: "Harga Jual" }];
    sheet.addRow({ sku: "SKU-E2E-1", price: 12500 });

    const buffer = await source.xlsx.writeBuffer();
    const restored = new ExcelJS.Workbook();
    await restored.xlsx.load(buffer);

    expect(restored.getWorksheet("Produk")?.getRow(2).getCell(1).value).toBe("SKU-E2E-1");
    expect(restored.getWorksheet("Produk")?.getRow(2).getCell(2).value).toBe(12500);
  });
});
