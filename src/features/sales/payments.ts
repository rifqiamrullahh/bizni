/**
 * Payment settlement (pure).
 *
 * Rules
 *  - Non-cash payments (transfer, QRIS, e-wallet, card) are applied first and
 *    may NOT exceed the outstanding bill (no change is given on non-cash).
 *  - Cash is applied last; any excess over the outstanding bill is change.
 *  - Remaining unpaid amount becomes `dueAmount` (pembayaran tempo) which is
 *    only allowed when credit is permitted AND a customer is selected.
 */
import { assertRupiah, type Rupiah } from "@/lib/utils/money";

export type PaymentType = "cash" | "transfer" | "qris" | "ewallet" | "card" | "credit";

export interface PaymentInput {
  methodId: string;
  type: PaymentType;
  /** For cash: the amount handed over by the customer (uang diterima). */
  amount: Rupiah;
  reference?: string | null;
}

export interface AppliedPayment {
  methodId: string;
  type: Exclude<PaymentType, "credit">;
  amount: Rupiah; // applied to bill
  tendered: Rupiah; // received
  reference: string | null;
}

export interface Settlement {
  payments: AppliedPayment[];
  paidAmount: Rupiah;
  tenderedAmount: Rupiah;
  changeAmount: Rupiah;
  dueAmount: Rupiah;
}

export class PaymentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentError";
  }
}

export interface SettleOptions {
  allowCredit: boolean;
  hasCustomer: boolean;
}

export function settlePayments(grandTotal: Rupiah, inputs: PaymentInput[], options: SettleOptions): Settlement {
  assertRupiah(grandTotal, "Total");
  let remaining = grandTotal;
  const applied: AppliedPayment[] = [];

  const nonCash = inputs.filter((p) => p.type !== "cash" && p.type !== "credit");
  const cash = inputs.filter((p) => p.type === "cash");
  if (inputs.some((p) => p.type === "credit")) {
    throw new PaymentError("Tempo dicatat sebagai sisa tagihan, bukan baris pembayaran");
  }

  for (const p of nonCash) {
    assertRupiah(p.amount, "Nominal pembayaran");
    if (p.amount === 0) continue;
    if (p.amount > remaining) {
      throw new PaymentError("Pembayaran non-tunai melebihi sisa tagihan");
    }
    remaining -= p.amount;
    applied.push({
      methodId: p.methodId,
      type: p.type as AppliedPayment["type"],
      amount: p.amount,
      tendered: p.amount,
      reference: p.reference?.trim() || null,
    });
  }

  let change = 0;
  for (const p of cash) {
    assertRupiah(p.amount, "Uang diterima");
    if (p.amount === 0) continue;
    const used = Math.min(p.amount, remaining);
    if (used === 0) {
      // Bill already settled; whole amount would be change — reject to avoid confusion.
      throw new PaymentError("Tagihan sudah lunas, hapus pembayaran tunai tambahan");
    }
    remaining -= used;
    change += p.amount - used;
    applied.push({ methodId: p.methodId, type: "cash", amount: used, tendered: p.amount, reference: null });
  }

  if (remaining > 0) {
    if (!options.allowCredit) throw new PaymentError("Pembayaran kurang dari total tagihan");
    if (!options.hasCustomer) throw new PaymentError("Pilih pelanggan untuk pembayaran tempo");
  }

  const paidAmount = applied.reduce((s, p) => s + p.amount, 0);
  const tenderedAmount = applied.reduce((s, p) => s + p.tendered, 0);
  return { payments: applied, paidAmount, tenderedAmount, changeAmount: change, dueAmount: remaining };
}

/** Quick-cash suggestions for the cashier (exact + common denominations). */
export function quickCashOptions(total: Rupiah): Rupiah[] {
  const denominations = [1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000];
  const options = new Set<Rupiah>([total]);
  for (const d of denominations) {
    const rounded = Math.ceil(total / d) * d;
    if (rounded >= total) options.add(rounded);
  }
  return [...options].filter((v) => v > 0).sort((a, b) => a - b).slice(0, 5);
}
