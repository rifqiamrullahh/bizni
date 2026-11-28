/**
 * Money utilities. All money in KasirPro is an integer number of Rupiah.
 * Intermediate multiplications use BigInt so that quantity × price never
 * loses precision, and rounding is explicit (half-up, matching
 * PostgreSQL's round() for non-negative numerics).
 */

export type Rupiah = number;

export const BASIS_POINTS = 10_000;
export const QTY_SCALE = 1_000; // quantities are handled with 3 decimals

export function assertRupiah(value: number, label = "nilai"): Rupiah {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} harus bilangan bulat Rupiah >= 0`);
  }
  return value;
}

/** Divide two non-negative bigints rounding half-up. */
export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= BigInt(0)) throw new RangeError("Pembagi harus positif");
  if (numerator < BigInt(0)) throw new RangeError("Pembilang harus >= 0");
  const q = numerator / denominator;
  const r = numerator % denominator;
  return r * BigInt(2) >= denominator ? q + BigInt(1) : q;
}

/** Converts a decimal quantity into integer thousandths (milli-units). */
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

/** price × quantity rounded half-up to whole Rupiah. */
export function multiplyPrice(price: Rupiah, quantity: number): Rupiah {
  assertRupiah(price, "Harga");
  const result = divRoundHalfUp(BigInt(price) * BigInt(toMilli(quantity)), BigInt(QTY_SCALE));
  return toSafeNumber(result);
}

/** amount × bp / 10000, rounded half-up. */
export function percentOf(amount: Rupiah, basisPoints: number): Rupiah {
  assertRupiah(amount);
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > BASIS_POINTS) {
    throw new RangeError("Persentase harus 0-100%");
  }
  return toSafeNumber(divRoundHalfUp(BigInt(amount) * BigInt(basisPoints), BigInt(BASIS_POINTS)));
}

export function toSafeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Nilai terlalu besar");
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

/** "Rp 12.500" without currency style quirks (used on thermal receipts). */
export function formatRupiahPlain(value: Rupiah): string {
  return plainFormatter.format(value);
}

export function formatQty(value: number): string {
  return qtyFormatter.format(value);
}

/** Parses user input like "12.500", "Rp 12.500", "12500" into integer Rupiah. */
export function parseRupiahInput(input: string): Rupiah | null {
  const digits = input.replace(/[^0-9]/g, "");
  if (digits === "") return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

/** Percent (e.g. 12.5) to basis points (1250). */
export function percentToBp(percent: number): number {
  return Math.round(percent * 100);
}

export function bpToPercent(bp: number): number {
  return bp / 100;
}
