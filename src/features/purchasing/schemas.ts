import { z } from "zod";

const quantity = z.number().positive().max(1_000_000)
  .refine((v) => Math.abs(Math.round(v * 1000) - v * 1000) < 1e-6, "Maksimal 3 angka desimal");
const rupiah = z.number().int().min(0).max(1_000_000_000_000);

export const purchaseCreateSchema = z.object({
  clientTxId: z.uuid(),
  supplierId: z.uuid(),
  branchId: z.uuid(),
  warehouseId: z.uuid(),
  dueDate: z.iso.date().nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  items: z.array(z.object({
    variantId: z.uuid(),
    quantity,
    unitCost: rupiah,
  })).min(1).max(200),
});

export const purchaseReceiveSchema = z.object({
  clientTxId: z.uuid(),
  note: z.string().trim().max(500).nullable().optional(),
  items: z.array(z.object({ purchaseItemId: z.uuid(), quantity })).min(1).max(200),
});
export const purchasePaymentSchema = z.object({
  clientTxId: z.uuid(),
  paymentMethodId: z.uuid(),
  amount: rupiah.positive(),
  reference: z.string().trim().max(120).nullable().optional(),
});
export const purchaseReturnSchema = z.object({
  clientTxId: z.uuid(),
  reason: z.string().trim().min(3).max(500),
  items: z.array(z.object({ purchaseItemId: z.uuid(), quantity })).min(1).max(200),
});

export const supplierCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30).nullable().optional(),
  contactName: z.string().trim().max(120).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  paymentTermDays: z.number().int().min(0).max(365).default(0),
});
