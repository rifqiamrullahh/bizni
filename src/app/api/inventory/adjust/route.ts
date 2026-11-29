import { NextResponse } from "next/server";
import { assertBranchAccess, requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, HttpError, mapDatabaseError, readJson } from "@/lib/utils/http";
import { adjustmentSchema } from "@/features/inventory/schemas";

export const dynamic = "force-dynamic";

/** Records a stock adjustment as a ledger movement (never edits balances directly). */
export const POST = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("inventory.manage");
  await rateLimit(`adjust:${ctx.user.id}`, 60, 60_000);
  const input = adjustmentSchema.parse(await readJson(request));
  assertBranchAccess(ctx, input.branchId);
  const admin = createSupabaseAdminClient();
  const { data: wh } = await admin.from("warehouses").select("id").eq("tenant_id", ctx.tenantId).eq("branch_id", input.branchId).eq("is_default", true).maybeSingle();
  if (!wh) throw new HttpError(400, "no_warehouse", "Cabang belum memiliki gudang");
  const { data, error } = await admin.rpc("adjust_stock", {
    p_tenant: ctx.tenantId,
    p_actor: ctx.user.id,
    p_warehouse: wh.id,
    p_variant: input.variantId,
    p_type: input.type,
    p_quantity: input.quantity,
    p_note: input.note,
  });
  if (error) throw mapDatabaseError(error);
  return NextResponse.json({ data: { balance: data } }, { status: 201 });
});
