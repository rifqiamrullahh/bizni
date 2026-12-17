import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).nullable().transform((v) => (v ? v : null));

export const storeSettingsSchema = z.object({
  storeName: z.string().trim().min(1, "Nama toko wajib diisi").max(120),
  themeColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Warna harus berupa HEX, contoh #2563EB"),
  logoPath: z.string().max(300).nullable(),
  address: optionalText(300),
  whatsapp: z
    .string()
    .trim()
    .nullable()
    .transform((v) => (v ? v.replace(/[^0-9+]/g, "") : null))
    .refine((v) => v === null || /^[0-9+]{6,20}$/.test(v), "Nomor WhatsApp tidak valid"),
  email: z.email("Email tidak valid").nullable().or(z.literal("").transform(() => null)),
  instagram: optionalText(100),
  facebook: optionalText(100),
  tiktok: optionalText(100),
  website: optionalText(200),
  timezone: z.enum(["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"]),
  taxEnabled: z.boolean(),
  taxRateBp: z.number().int().min(0).max(10_000),
  taxInclusive: z.boolean(),
  taxLabel: z.string().trim().min(1).max(20),
  receiptPaper: z.enum(["58", "80"]),
  barcodeFormat: z.enum(["EAN13", "EAN8", "UPC", "CODE128", "CODE39"]),
  barcodePrefix: z.string().regex(/^[0-9]{0,6}$/, "Prefix 0-6 digit angka"),
  invoicePrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,10}$/, "1-10 huruf besar/angka/-"),
  invoiceReset: z.enum(["daily", "monthly", "yearly", "never"]),
  maxCashierDiscountBp: z.number().int().min(0).max(10_000),
  allowNegativeStock: z.boolean(),
  allowCreditSales: z.boolean(),
});
export type StoreSettingsInput = z.input<typeof storeSettingsSchema>;

export const receiptTemplateSchema = z.object({
  paperWidth: z.enum(["58", "80"]),
  showLogo: z.boolean(),
  showAddress: z.boolean(),
  showWhatsapp: z.boolean(),
  showCashier: z.boolean(),
  showCustomer: z.boolean(),
  showSku: z.boolean(),
  headerText: optionalText(300),
  footerText: optionalText(300),
});
export type ReceiptTemplateInput = z.input<typeof receiptTemplateSchema>;

export const paymentMethodSchema = z.object({
  type: z.enum(["cash", "transfer", "qris", "ewallet", "card"]),
  name: z.string().trim().min(1).max(60),
  accountInfo: optionalText(120),
});
