import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { can } from "@/lib/permissions/permissions";
import type { TenantContext } from "@/lib/auth/context";
import { HttpError, mapDatabaseError } from "@/lib/utils/http";
import { toSaveProductPayload, type ProductData } from "./schemas";

/**
 * Saves product via save_product() using the USER's session (RLS applies),
 * then records initial stock as ledger movements (requires inventory.manage).
 */
export async function saveProduct(ctx: TenantContext, data: ProductData, productId?: string): Promise<{ id: string; stockApplied: number }> {
  const withStock = data.variants.filter((v) => (v.initialStock ?? 0) > 0);
  if (!productId && withStock.length > 0 && data.trackStock && ctx.activeBranchId && !can(ctx.permissions, "inventory.manage")) {
    throw new HttpError(403, "forbidden", "Anda tidak memiliki izin mengisi stok awal");
  }

  const supabase = await createSupabaseServerClient();
  const { data: id, error } = await supabase.rpc("save_product", { p: toSaveProductPayload(ctx.tenantId, data, productId) });
  if (error) {
    if (error.code === "23505") throw new HttpError(409, "duplicate", "SKU atau barcode sudah digunakan produk lain");
    throw mapDatabaseError(error);
  }
  if (!id) throw new HttpError(500, "save_failed", "Gagal menyimpan produk");

  let stockApplied = 0;
  if (!productId && withStock.length > 0 && data.trackStock && ctx.activeBranchId) {
    const admin = createSupabaseAdminClient();
    const { data: wh } = await admin
      .from("warehouses")
      .select("id")
      .eq("tenant_id", ctx.tenantId)
      .eq("branch_id", ctx.activeBranchId)
      .eq("is_default", true)
      .single();
    const { data: variants } = await admin
      .from("product_variants")
      .select("id, sku")
      .eq("tenant_id", ctx.tenantId)
      .eq("product_id", id)
      .is("deleted_at", null);
    const bySku = new Map((variants ?? []).map((v) => [v.sku.toLowerCase(), v.id]));
    for (const v of withStock) {
      const variantId = bySku.get(v.sku.toLowerCase());
      if (!variantId || !wh) continue;
      const { error: stockError } = await admin.rpc("adjust_stock", {
        p_tenant: ctx.tenantId,
        p_actor: ctx.user.id,
        p_warehouse: wh.id,
        p_variant: variantId,
        p_type: "initial",
        p_quantity: v.initialStock ?? 0,
        p_note: "Stok awal",
      });
      if (stockError) throw mapDatabaseError(stockError);
      stockApplied++;
    }
  }
  return { id, stockApplied };
}

export async function deleteProduct(ctx: TenantContext, productId: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("delete_product", { p_tenant: ctx.tenantId, p_product: productId });
  if (error) throw mapDatabaseError(error);
}
