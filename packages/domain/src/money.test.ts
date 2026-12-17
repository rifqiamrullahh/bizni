import { describe, expect, it } from "vitest";
import {
  assertRupiah,
  divRoundHalfUp,
  multiplyPrice,
  percentOf,
  toMilli,
} from "./money";

describe("shared money arithmetic", () => {
  it("uses integer Rupiah and rejects fractional or negative money", () => {
    expect(assertRupiah(12_500)).toBe(12_500);
    expect(() => assertRupiah(12.5)).toThrow();
    expect(() => assertRupiah(-1)).toThrow();
  });

  it("converts quantities to thousandths", () => {
    expect(toMilli(1.25)).toBe(1_250);
    expect(() => toMilli(1.2345)).toThrow();
  });

  it("rounds price multiplication half-up", () => {
    expect(multiplyPrice(101, 1.5)).toBe(152);
    expect(multiplyPrice(100, 1.5)).toBe(150);
  });

  it("calculates basis-point percentages without floating point", () => {
    expect(percentOf(100_000, 1_250)).toBe(12_500);
    expect(divRoundHalfUp(5n, 2n)).toBe(3n);
  });
});
