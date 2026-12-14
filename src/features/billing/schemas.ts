import { z } from "zod";

export const manualPaymentRequestSchema = z.object({
  planCode: z.string().trim().min(2).max(40),
  months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]),
  note: z
    .string()
    .trim()
    .max(300, "Catatan maksimal 300 karakter")
    .optional()
    .transform((value) => (value ? value : null)),
});

export type ManualPaymentRequestInput = z.input<typeof manualPaymentRequestSchema>;
export type ManualPaymentRequestData = z.output<typeof manualPaymentRequestSchema>;
