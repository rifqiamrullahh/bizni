import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { TenantContext } from "@/lib/auth/context";
import { HttpError, mapDatabaseError } from "@/lib/utils/http";
import { toSaveProductPayload, type ProductData } from "./schemas";

export async function saveProduct(ctx: TenantContext, data: ProductData, productId?: string): Promise<{ id: string; stockApplied: number }> {
  const withStock = data.variants.filter((v) => (v.initialStock ?? 0) > 0);
  const initialStock =
    !productId && data.trackStock && ctx.activeBranchId
      ? withStock.map((v) => ({ sku: v.sku, quantity: v.initialStock ?? 0 }))
      : [];

  const supabase = await createSupabaseServerClient();
  const { data: id, error } = await supabase.rpc("save_product_with_initial_stock", {
    p_product: toSaveProductPayload(ctx.tenantId, data, productId),
    ...(ctx.activeBranchId ? { p_branch: ctx.activeBranchId } : {}),
    p_initial_stock: initialStock,
  });
  if (error) {
    if (error.code === "23505") throw new HttpError(409, "duplicate", "SKU atau barcode sudah digunakan produk lain");
    throw mapDatabaseError(error);
  }
  if (!id) throw new HttpError(500, "save_failed", "Gagal menyimpan produk");
  return { id, stockApplied: initialStock.length };
}
export async function deleteProduct(ctx: TenantContext, productId: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("delete_product", { p_tenant: ctx.tenantId, p_product: productId });
  if (error) throw mapDatabaseError(error);
}
