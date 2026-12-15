import { NextResponse } from "next/server";
import { assertBranchAccess, requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { apiHandler, HttpError } from "@/lib/utils/http";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("purchases.view");
  const branchId = new URL(request.url).searchParams.get("branchId");
  if (!branchId) throw new HttpError(400, "branch_required", "Cabang wajib dipilih");
  assertBranchAccess(ctx, branchId);
  const admin = createSupabaseAdminClient();
  const [suppliers, warehouses, variants, paymentMethods] = await Promise.all([
    admin.from("suppliers").select("id,name,phone").eq("tenant_id", ctx.tenantId).is("deleted_at", null).order("name").limit(1000),
    admin.from("warehouses").select("id,name,code,is_default").eq("tenant_id", ctx.tenantId).eq("branch_id", branchId).eq("status", "active").order("name"),
    admin.from("product_variants").select("id,sku,name,cost_price,products!inner(name)").eq("tenant_id", ctx.tenantId).eq("status", "active").is("deleted_at", null).eq("products.status", "active").is("products.deleted_at", null).order("sku").limit(5000),
    admin.from("payment_methods").select("id,name,type").eq("tenant_id", ctx.tenantId).eq("is_active", true).neq("type", "credit").order("sort_order"),
  ]);
  for (const result of [suppliers, warehouses, variants, paymentMethods]) {
    if (result.error) throw result.error;
  }
  return NextResponse.json({ data: {
    suppliers: suppliers.data ?? [],
    warehouses: warehouses.data ?? [],
    variants: (variants.data ?? []).map((v) => ({ id: v.id, sku: v.sku, name: [v.products.name, v.name].filter(Boolean).join(" - "), costPrice: v.cost_price })),
    paymentMethods: paymentMethods.data ?? [],
  } });
});
