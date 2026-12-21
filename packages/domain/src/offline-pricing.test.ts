import { expect, it } from "vitest";
import { parseDiscount, refundShare } from "./offline-pricing";
it("accepts rupiah and fractional percentages and rejects malformed input", () => {
  expect(parseDiscount("7,25%")).toEqual({ kind: "percent", value: 725 });
  expect(parseDiscount("5000")).toEqual({ kind: "amount", value: 5000 });
  for (const value of ["101%", "-10", "1.2", "1e5", "1%2"])
    expect(() => parseDiscount(value)).toThrow();
});
it("allocates the exact post-discount taxed value across partial returns", () => {
  const lines = [
    {
      id: "x",
      quantityMilli: 3000,
      returnedQuantityMilli: 0,
      lineTotal: 20000,
    },
    {
      id: "y",
      quantityMilli: 1000,
      returnedQuantityMilli: 0,
      lineTotal: 10000,
    },
  ];
  let sum = 0;
  for (let i = 0; i < 3; i++) {
    sum += refundShare(lines, 27901, "x", 1000);
    lines[0]!.returnedQuantityMilli += 1000;
  }
  expect(sum + refundShare(lines, 27901, "y", 1000)).toBe(27901);
});
