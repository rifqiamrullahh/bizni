/**
 * Platform-independent money and quantity arithmetic.
 * Monetary values are integer Rupiah; fractional quantities use 3 decimal places.
 */
export type Rupiah = number;

export const BASIS_POINTS = 10_000;
export const QTY_SCALE = 1_000;

export function assertRupiah(value: number, label = "nilai"): Rupiah {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} harus bilangan bulat Rupiah >= 0`);
  }
  return value;
}

export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError("Pembagi harus positif");
  if (numerator < 0n) throw new RangeError("Pembilang harus >= 0");
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  return remainder * 2n >= denominator ? quotient + 1n : quotient;
}

export function toMilli(quantity: number): number {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new RangeError("Kuantitas harus lebih dari 0");
  }
  const milli = Math.round(quantity * QTY_SCALE);
  if (Math.abs(milli - quantity * QTY_SCALE) > 1e-6) {
    throw new RangeError("Kuantitas maksimal 3 angka desimal");
  }
  return milli;
}

export function multiplyPrice(price: Rupiah, quantity: number): Rupiah {
  assertRupiah(price, "Harga");
  return toSafeNumber(
    divRoundHalfUp(BigInt(price) * BigInt(toMilli(quantity)), BigInt(QTY_SCALE)),
  );
}

export function percentOf(amount: Rupiah, basisPoints: number): Rupiah {
  assertRupiah(amount);
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > BASIS_POINTS) {
    throw new RangeError("Persentase harus 0-100%");
  }
  return toSafeNumber(
    divRoundHalfUp(BigInt(amount) * BigInt(basisPoints), BigInt(BASIS_POINTS)),
  );
}

export function toSafeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError("Nilai terlalu besar");
  }
  return Number(value);
}

const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const plainFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const qtyFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });

export function formatRupiah(value: Rupiah): string {
  return idrFormatter.format(value).replace(/ /g, " ");
}

export function formatRupiahPlain(value: Rupiah): string {
  return plainFormatter.format(value);
}

export function formatQty(value: number): string {
  return qtyFormatter.format(value);
}

export function parseRupiahInput(input: string): Rupiah | null {
  const digits = input.replace(/[^0-9]/g, "");
  if (digits === "") return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

export function percentToBp(percent: number): number {
  return Math.round(percent * 100);
}

export function bpToPercent(bp: number): number {
  return bp / 100;
}
