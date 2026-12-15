import { z } from "zod";
import { validateBarcode, type BarcodeFormat } from "@/features/barcode/barcode";

const rupiah = z.number({ error: "Wajib diisi" }).int("Harus bilangan bulat").min(0, "Tidak boleh negatif").max(1_000_000_000_000);
const optionalRupiah = rupiah.nullable();
const qty = z.number().min(0).max(1_000_000);

export const barcodeFormatSchema = z.enum(["EAN13", "EAN8", "UPC", "CODE128", "CODE39"]);

export const variantSchema = z
  .object({
    id: z.uuid().nullish(),
    sku: z
      .string()
      .trim()
      .min(1, "SKU wajib diisi")
      .max(64)
      .regex(/^[A-Za-z0-9._/-]+$/, "SKU hanya huruf, angka, . _ / -"),
    name: z.string().trim().max(120).default(""),
    costPrice: rupiah,
    sellPrice: rupiah,
    wholesalePrice: optionalRupiah,
    wholesaleMinQty: z.number().positive().max(1_000_000).nullable(),
    memberPrice: optionalRupiah,
    minStock: qty.default(0),
    barcode: z.string().trim().max(64).nullable(),
    barcodeFormat: barcodeFormatSchema.default("CODE128"),
    initialStock: qty.nullish(),
    status: z.enum(["active", "inactive"]).default("active"),
  })
  .superRefine((v, ctx) => {
    if ((v.wholesalePrice == null) !== (v.wholesaleMinQty == null)) {
      ctx.addIssue({ code: "custom", path: ["wholesaleMinQty"], message: "Harga grosir dan minimal qty harus diisi bersama" });
    }
    if (v.barcode) {
      const check = validateBarcode(v.barcode, v.barcodeFormat as BarcodeFormat);
      if (!check.valid) ctx.addIssue({ code: "custom", path: ["barcode"], message: check.message ?? "Barcode tidak valid" });
    }
    if (v.sellPrice < v.costPrice) {
      // Allowed (promo/clearance) but flagged in UI; not an error.
    }
  });

export const productSchema = z
  .object({
    name: z.string().trim().min(1, "Nama produk wajib diisi").max(160),
    description: z.string().trim().max(4000).nullable().default(null),
    categoryId: z.uuid().nullable().default(null),
    brandId: z.uuid().nullable().default(null),
    unitId: z.uuid().nullable().default(null),
    imagePath: z.string().max(300).nullable().default(null),
    trackStock: z.boolean().default(true),
    status: z.enum(["active", "inactive"]).default("active"),
    variants: z.array(variantSchema).min(1, "Minimal satu varian").max(200),
  })
  .superRefine((p, ctx) => {
    const skus = new Map<string, number>();
    const barcodes = new Map<string, number>();
    p.variants.forEach((v, i) => {
      const s = v.sku.toLowerCase();
      if (skus.has(s)) ctx.addIssue({ code: "custom", path: ["variants", i, "sku"], message: "SKU duplikat" });
      skus.set(s, i);
      if (v.barcode) {
        if (barcodes.has(v.barcode)) ctx.addIssue({ code: "custom", path: ["variants", i, "barcode"], message: "Barcode duplikat" });
        barcodes.set(v.barcode, i);
      }
    });
  });

export type ProductInput = z.input<typeof productSchema>;
export type ProductData = z.output<typeof productSchema>;
export type VariantInput = z.input<typeof variantSchema>;

/** Converts validated form data into the jsonb payload for save_product(). */
export function toSaveProductPayload(tenantId: string, data: ProductData, productId?: string, branchId?: string | null) {
  return {
    tenant_id: tenantId,
    branch_id: branchId ?? null,
    id: productId ?? null,
    name: data.name,
    description: data.description,
    category_id: data.categoryId,
    brand_id: data.brandId,
    unit_id: data.unitId,
    image_path: data.imagePath,
    track_stock: data.trackStock,
    status: data.status,
    variants: data.variants.map((v) => ({
      id: v.id ?? null,
      sku: v.sku,
      name: v.name,
      cost_price: v.costPrice,
      sell_price: v.sellPrice,
      wholesale_price: v.wholesalePrice,
      wholesale_min_qty: v.wholesaleMinQty,
      member_price: v.memberPrice,
      min_stock: v.minStock,
      barcode: v.barcode,
      barcode_format: v.barcodeFormat,
      status: v.status,
      initial_stock: v.initialStock ?? null,
    })),
  };
}
