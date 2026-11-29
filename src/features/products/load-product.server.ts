import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ProductInput } from "./schemas";

export async function loadProductForEdit(tenantId: string, id: string): Promise<ProductInput | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, name, description, category_id, brand_id, unit_id, image_path, track_stock, status, product_variants(id, sku, name, cost_price, sell_price, wholesale_price, wholesale_min_qty, member_price, min_stock, status, is_default, deleted_at, created_at, product_barcodes(barcode, format, is_primary))",
    )
    .eq("tenant_id", tenantId)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const variants = data.product_variants
    .filter((v) => v.deleted_at === null)
    .sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.created_at.localeCompare(b.created_at));
  return {
    name: data.name,
    description: data.description,
    categoryId: data.category_id,
    brandId: data.brand_id,
    unitId: data.unit_id,
    imagePath: data.image_path,
    trackStock: data.track_stock,
    status: data.status,
    variants: variants.map((v) => {
      const bc = v.product_barcodes.find((b) => b.is_primary) ?? v.product_barcodes[0];
      return {
        id: v.id,
        sku: v.sku,
        name: v.name,
        costPrice: v.cost_price,
        sellPrice: v.sell_price,
        wholesalePrice: v.wholesale_price,
        wholesaleMinQty: v.wholesale_min_qty,
        memberPrice: v.member_price,
        minStock: v.min_stock,
        barcode: bc?.barcode ?? null,
        barcodeFormat: bc?.format ?? "CODE128",
        status: v.status,
        initialStock: null,
      };
    }),
  };
}

export async function loadBarcodePrefix(tenantId: string): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("store_settings").select("barcode_prefix").eq("tenant_id", tenantId).maybeSingle();
  return data?.barcode_prefix ?? "20";
}
