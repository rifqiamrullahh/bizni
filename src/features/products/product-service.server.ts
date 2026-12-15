import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { TenantContext } from "@/lib/auth/context";
import { HttpError, mapDatabaseError } from "@/lib/utils/http";
import { toSaveProductPayload, type ProductData } from "./schemas";

/**
 * Saves product via save_product() using the USER's session (RLS applies),
 * then records initial stock as ledger movements (requires inventory.manage).
 */
export async function saveProduct(ctx: TenantContext, data: ProductData, productId?: string): Promise<{ id: string; stockApplied: number }> {
  const supabase = await createSupabaseServerClient();
  const { data: id, error } = await supabase.rpc("save_product_with_initial_stock", {
    p: toSaveProductPayload(ctx.tenantId, data, productId, ctx.activeBranchId),
  });
  if (error) {
    if (error.code === "23505") throw new HttpError(409, "duplicate", "SKU atau barcode sudah digunakan produk lain");
    throw mapDatabaseError(error);
  }
  if (!id) throw new HttpError(500, "save_failed", "Gagal menyimpan produk");

  const stockApplied =
    !productId && data.trackStock
      ? data.variants.filter((variant) => (variant.initialStock ?? 0) > 0).length
      : 0;

  return { id, stockApplied };
}
export async function deleteProduct(ctx: TenantContext, productId: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("delete_product", { p_tenant: ctx.tenantId, p_product: productId });
  if (error) throw mapDatabaseError(error);
}
