import type { DiscountInput } from "./pricing";

export function parseDiscount(text: string): DiscountInput | null {
  const value = text.trim().replace(",", ".");
  if (!value) return null;
  if (/^\d{1,3}(\.\d{1,2})?%$/.test(value)) {
    const bp = Math.round(Number(value.slice(0, -1)) * 100);
    if (bp <= 10000) return { kind: "percent", value: bp };
  }
  if (/^\d{1,12}$/.test(value)) return { kind: "amount", value: Number(value) };
  throw Error(
    "Masukkan nominal rupiah atau persen 0–100%, misalnya 5000 atau 7,5%.",
  );
}

// Assign fractional rupiah by cumulative line boundaries, then by returned units.
export function refundShare(
  lines: {
    id: string;
    lineTotal: number;
    quantityMilli: number;
    returnedQuantityMilli: number;
  }[],
  net: number,
  id: string,
  qty: number,
) {
  const total = lines.reduce((sum, line) => sum + BigInt(line.lineTotal), 0n);
  if (!total) return 0;
  let before = 0n;
  for (const line of lines) {
    const end = before + BigInt(line.lineTotal);
    if (line.id === id) {
      const amount =
        (end * BigInt(net)) / total - (before * BigInt(net)) / total;
      const part = (n: number) =>
        (amount * BigInt(n)) / BigInt(line.quantityMilli);
      return Number(
        part(line.returnedQuantityMilli + qty) -
          part(line.returnedQuantityMilli),
      );
    }
    before = end;
  }
  throw Error("Barang bukan bagian dari penjualan.");
}
