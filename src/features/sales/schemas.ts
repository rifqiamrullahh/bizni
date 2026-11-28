import { z } from "zod";

const rupiah = z.number().int("Nominal harus bilangan bulat").min(0).max(1_000_000_000_000);
const quantity = z
  .number()
  .positive("Kuantitas harus lebih dari 0")
  .max(1_000_000)
  .refine((v) => Math.abs(Math.round(v * 1000) - v * 1000) < 1e-6, "Maksimal 3 angka desimal");

export const discountSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("percent"), value: z.number().int().min(0).max(10_000) }),
  z.object({ kind: z.literal("amount"), value: rupiah }),
]);

export const paymentTypeSchema = z.enum(["cash", "transfer", "qris", "ewallet", "card", "credit"]);

export const checkoutLineSchema = z.object({
  variantId: z.uuid(),
  quantity,
  discount: discountSchema.nullish(),
  /** Price charged on the device; only used for offline replays. */
  unitPrice: rupiah.nullish(),
});

export const checkoutPaymentSchema = z.object({
  methodId: z.uuid(),
  type: paymentTypeSchema,
  amount: rupiah,
  reference: z.string().trim().max(100).nullish(),
});

export const checkoutRequestSchema = z.object({
  clientTxId: z.uuid(),
  branchId: z.uuid(),
  customerId: z.uuid().nullish(),
  lines: z.array(checkoutLineSchema).min(1, "Keranjang kosong").max(500),
  transactionDiscount: discountSchema.nullish(),
  shippingFee: rupiah.default(0),
  note: z.string().trim().max(500).nullish(),
  payments: z.array(checkoutPaymentSchema).max(10),
  dueDate: z.iso.date().nullish(),
  source: z.enum(["online", "offline"]).default("online"),
  deviceId: z.string().min(8).max(64).nullish(),
  clientCreatedAt: z.iso.datetime({ offset: true }).nullish(),
  /** Grand total displayed to the cashier; server refuses online sales if it differs. */
  expectedGrandTotal: rupiah.nullish(),
});

export type CheckoutRequest = z.infer<typeof checkoutRequestSchema>;
export type CheckoutRequestInput = z.input<typeof checkoutRequestSchema>;

export const voidRequestSchema = z.object({
  reason: z.string().trim().min(3, "Alasan minimal 3 karakter").max(300),
});

export interface CheckoutResult {
  saleId: string;
  invoiceNumber: string;
  duplicate: boolean;
  needsReview: boolean;
  reviewReason: string | null;
  grandTotal: number;
  changeAmount: number;
  dueAmount: number;
}
