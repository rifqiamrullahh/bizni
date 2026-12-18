import { describe, expect, it } from "vitest";
import { previewProductImport } from "./product-import";

describe("product import preview", () => {
  it("recognizes SID Retail headers and preserves barcode strings with leading zeroes", () => {
    const result = previewProductImport(
      ["KODE_BARANG", "KODE_BARCODE", "NAMA", "HPP", "HARGA_TOKO_1", "TOKO", "SATUAN_1", "KATEGORI"],
      [{ KODE_BARANG: "01010158", KODE_BARCODE: "070121", NAMA: "HEM PRINT PREMIUM", HPP: 0, HARGA_TOKO_1: 97500, TOKO: 3, SATUAN_1: "PCS", KATEGORI: "HEM" }],
    );
    expect(result.source).toBe("sid-retail");
    expect(result.records[0]).toMatchObject({ sku: "01010158", barcode: "070121", name: "HEM PRINT PREMIUM", sellPrice: 97500, stockMilli: 3000 });
  });
  it("reports duplicate barcode and SKU values", () => {
    const result = previewProductImport(["SKU", "BARCODE", "NAMA", "HARGA"], [
      { SKU: "A-1", BARCODE: "00123", NAMA: "A", HARGA: 100 },
      { SKU: "A-1", BARCODE: "00123", NAMA: "B", HARGA: 200 },
    ]);
    expect(result.invalidRows).toBe(2);
    expect(result.duplicateBarcodes).toEqual(["00123"]);
    expect(result.duplicateSkus).toEqual(["A-1"]);
  });
  it("detects collisions between primary and alternate barcodes", () => {
    const result = previewProductImport(
      ["KODE_BARANG", "KODE_BARCODE", "KODE_BARCODE_2", "NAMA", "HARGA_TOKO_1"],
      [
        { KODE_BARANG: "A-1", KODE_BARCODE: "00123", KODE_BARCODE_2: "00999", NAMA: "A", HARGA_TOKO_1: 100 },
        { KODE_BARANG: "B-1", KODE_BARCODE: "00999", KODE_BARCODE_2: "", NAMA: "B", HARGA_TOKO_1: 200 },
      ],
    );
    expect(result.duplicateBarcodes).toEqual(["00999"]);
    expect(result.invalidRows).toBe(2);
  });
  it("combines size and color into the imported variant label", () => {
    const result = previewProductImport(
      ["KODE_BARANG", "KODE_BARCODE", "NAMA", "HARGA_TOKO_1", "UKURAN", "WARNA"],
      [{ KODE_BARANG: "A-1", KODE_BARCODE: "00123", NAMA: "Kemeja", HARGA_TOKO_1: 50000, UKURAN: "XL", WARNA: "Biru" }],
    );
    expect(result.records[0]?.variantName).toBe("XL / Biru");
  });
  it("detects SKU duplicates without case sensitivity", () => {
    const result = previewProductImport(["SKU", "BARCODE", "NAMA", "HARGA"], [
      { SKU: "abc-1", BARCODE: "00123", NAMA: "A", HARGA: 100 },
      { SKU: "ABC-1", BARCODE: "00456", NAMA: "B", HARGA: 200 },
    ]);
    expect(result.duplicateSkus).toEqual(["abc-1"]);
    expect(result.invalidRows).toBe(2);
  });
  it("accepts generic headers and warns on negative opening stock", () => {
    const result = previewProductImport(["Product Name", "SKU", "Price", "Stock"], [
      { "Product Name": "Item", SKU: "IT-1", Price: 12000, Stock: -2 },
    ]);
    expect(result.source).toBe("generic");
    expect(result.records[0]?.warnings).toContain("Stok sumber negatif; stok awal dilewati dan perlu penyesuaian manual.");
  });
});
