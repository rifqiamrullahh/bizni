/**
 * Manual subscription payment helpers (pure, framework-free).
 *
 * Bizni does not activate a subscription when the owner says "I transferred".
 * The owner creates a pending request, transfers to the account configured by
 * the operator, and an operator verifies it with `scripts/billing.mjs`.
 */

export const MANUAL_MONTH_OPTIONS = [1, 3, 6, 12] as const;
export type ManualMonths = (typeof MANUAL_MONTH_OPTIONS)[number];

export function isManualMonths(value: unknown): value is ManualMonths {
  return typeof value === "number" && (MANUAL_MONTH_OPTIONS as readonly number[]).includes(value);
}

/** Amount for `months` at the plan's monthly price (server recomputes this). */
export function manualPaymentAmount(priceMonthly: number, months: number): number {
  if (!Number.isSafeInteger(priceMonthly) || priceMonthly <= 0) {
    throw new RangeError("Harga paket tidak valid");
  }
  if (!Number.isInteger(months) || months < 1 || months > 12) {
    throw new RangeError("Durasi perpanjangan tidak valid");
  }
  const total = priceMonthly * months;
  if (!Number.isSafeInteger(total)) throw new RangeError("Total pembayaran terlalu besar");
  return total;
}

/** Adds calendar months in UTC, clamping the day (31 Jan + 1 month = 28/29 Feb). */
export function addMonthsUtc(iso: string, months: number): string {
  const base = new Date(iso);
  if (Number.isNaN(base.getTime())) throw new RangeError("Tanggal tidak valid");
  const day = base.getUTCDate();
  const shifted = new Date(base);
  shifted.setUTCDate(1);
  shifted.setUTCMonth(shifted.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, 0)).getUTCDate();
  shifted.setUTCDate(Math.min(day, lastDay));
  return shifted.toISOString();
}

/**
 * New period end. Renewal starts from whichever is later: the current period
 * end (so unused days are not lost) or now (so an expired subscription starts
 * fresh today).
 */
export function nextPeriodEnd(currentEnd: string | null | undefined, months: number, now: Date = new Date()): string {
  const parsed = currentEnd ? new Date(currentEnd).getTime() : Number.NaN;
  const baseMs = Number.isNaN(parsed) ? now.getTime() : Math.max(parsed, now.getTime());
  return addMonthsUtc(new Date(baseMs).toISOString(), months);
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Short human-readable transfer code, e.g. BYN-261212-K7Q2M. */
export function paymentCode(now: Date = new Date(), random: () => number = Math.random): string {
  const stamp = now.toISOString().slice(2, 10).replace(/-/g, "");
  let suffix = "";
  for (let i = 0; i < 5; i += 1) {
    suffix += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)] ?? "X";
  }
  return `BYN-${stamp}-${suffix}`;
}

/** Converts an Indonesian phone number to international digits for wa.me. */
export function normalizeWhatsAppNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("62")) return digits.length >= 10 ? digits : null;
  if (digits.startsWith("0")) return digits.length >= 9 ? `62${digits.slice(1)}` : null;
  if (digits.startsWith("8")) return digits.length >= 9 ? `62${digits}` : null;
  return digits.length >= 10 ? digits : null;
}

export function whatsAppLink(number: string | null | undefined, message: string): string | null {
  const phone = normalizeWhatsAppNumber(number);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

const PAYMENT_STATUS_LABEL: Record<string, string> = {
  pending: "Menunggu verifikasi",
  paid: "Dibayar",
  failed: "Gagal",
  expired: "Kedaluwarsa",
  refunded: "Dikembalikan",
};

/**
 * A `paid` row only means the transfer was verified. The subscription is not
 * extended until `applied_at` exists, so the UI must not imply it is active.
 */
export function paymentStatusLabel(status: string, options: { applied?: boolean } = {}): string {
  if (status === "paid" && options.applied === false) return "Diverifikasi — menunggu aktivasi";
  return PAYMENT_STATUS_LABEL[status] ?? status;
}

export interface TransferMessageInput {
  tenantName: string;
  planName: string;
  months: number;
  amount: number;
  code: string;
}

/** Bank details for manual transfer, filled from server environment variables. */
export interface ManualTransferConfig {
  /** True only when bank name, account number and holder are all configured. */
  configured: boolean;
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  whatsapp: string | null;
}

/** Prefilled WhatsApp text so the owner only has to press Send. */
export function transferConfirmationMessage(input: TransferMessageInput): string {
  const amount = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(input.amount);
  return [
    "Halo Bizni, saya sudah melakukan transfer untuk perpanjangan langganan.",
    `Toko: ${input.tenantName}`,
    `Paket: ${input.planName} (${input.months} bulan)`,
    `Jumlah: ${amount}`,
    `Kode permintaan: ${input.code}`,
    "Mohon diverifikasi. Terima kasih.",
  ].join("\n");
}
