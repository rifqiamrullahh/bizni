import { z } from "zod";

export const adjustmentSchema = z.object({
  branchId: z.uuid(),
  variantId: z.uuid(),
  type: z.enum(["initial", "adjustment_in", "adjustment_out", "damage"]),
  quantity: z.number().positive("Kuantitas harus lebih dari 0").max(1_000_000),
  note: z.string().trim().min(3, "Keterangan minimal 3 karakter").max(300),
});
export type AdjustmentInput = z.infer<typeof adjustmentSchema>;

export const MOVEMENT_LABEL: Record<string, string> = {
  initial: "Stok awal",
  sale: "Penjualan",
  sale_void: "Batal jual",
  sale_return: "Retur jual",
  purchase_receipt: "Penerimaan",
  purchase_return: "Retur beli",
  adjustment_in: "Penyesuaian +",
  adjustment_out: "Penyesuaian −",
  damage: "Rusak",
  opname: "Stok opname",
  transfer_out: "Transfer keluar",
  transfer_in: "Transfer masuk",
};
