import { describe, expect, it } from "vitest";
import { detectFormat, generateInternalEan13, gs1CheckDigit, randomInternalEan13, validateBarcode } from "./barcode";

describe("barcode", () => {
  it("validates known EAN-13 / UPC-A / EAN-8", () => {
    expect(validateBarcode("4006381333931", "EAN13").valid).toBe(true);
    expect(validateBarcode("4006381333932", "EAN13").valid).toBe(false);
    expect(validateBarcode("036000291452", "UPC").valid).toBe(true);
    expect(validateBarcode("96385074", "EAN8").valid).toBe(true);
    expect(validateBarcode("9638507", "EAN8").valid).toBe(false);
  });
  it("computes check digit", () => {
    expect(gs1CheckDigit("400638133393")).toBe(1);
  });
  it("validates Code 39 / Code 128 charset", () => {
    expect(validateBarcode("ABC-123", "CODE39").valid).toBe(true);
    expect(validateBarcode("abc", "CODE39").valid).toBe(false);
    expect(validateBarcode("Batik#01", "CODE128").valid).toBe(true);
  });
  it("generates valid internal EAN-13", () => {
    const code = generateInternalEan13(42);
    expect(code).toHaveLength(13);
    expect(code.startsWith("20")).toBe(true);
    expect(validateBarcode(code, "EAN13").valid).toBe(true);
    expect(validateBarcode(randomInternalEan13("21"), "EAN13").valid).toBe(true);
  });
  it("detects formats", () => {
    expect(detectFormat("4006381333931")).toBe("EAN13");
    expect(detectFormat("SKU-1")).toBe("CODE128");
  });
});
