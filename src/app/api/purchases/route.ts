import { NextResponse } from "next/server";
import { assertBranchAccess, requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, HttpError, mapDatabaseError, readJson } from "@/lib/utils/http";
import { purchaseCreateSchema } from "@/features/purchasing/schemas";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("purchases.view");
  const branchId = new URL(request.url).searchParams.get("branchId");
  if (!branchId) throw new HttpError(400, "branch_required", "Cabang wajib dipilih");
  assertBranchAccess(ctx, branchId);
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("purchases")
    .select("id,po_number,status,order_date,due_date,subtotal,grand_total,paid_amount,payment_status,returned_amount,supplier_credit_amount,balance,note,supplier_id,suppliers(name),purchase_items(id,variant_id,quantity,received_quantity,unit_cost,line_total)")
    .eq("tenant_id", ctx.tenantId).eq("branch_id", branchId)
    .order("created_at", { ascending: false }).limit(200);
  if (error) throw error;
  return NextResponse.json({ data: data ?? [] });
});

export const POST = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("purchases.manage");
  await rateLimit(`purchases:${ctx.user.id}`, 30, 60_000);
  const input = purchaseCreateSchema.parse(await readJson(request));
  assertBranchAccess(ctx, input.branchId);
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("create_purchase", {
    p_tenant: ctx.tenantId,
    p_actor: ctx.user.id,
    p_client_tx_id: input.clientTxId,
    p_supplier_id: input.supplierId,
    p_branch_id: input.branchId,
    p_warehouse_id: input.warehouseId,
    p_items: input.items.map((item) => ({ variant_id: item.variantId, quantity: item.quantity, unit_cost: item.unitCost })),
    p_due_date: input.dueDate ?? undefined,
    p_note: input.note ?? undefined,
  });
  if (error) throw mapDatabaseError(error);
  const duplicate = typeof data === "object" && data !== null && "duplicate" in data && data.duplicate === true;
  return NextResponse.json({ data }, { status: duplicate ? 200 : 201 });
});
