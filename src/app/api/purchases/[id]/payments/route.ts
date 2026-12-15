import { NextResponse } from "next/server";
import { assertBranchAccess, requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { apiHandler, HttpError, mapDatabaseError, readJson } from "@/lib/utils/http";
import { purchasePaymentSchema } from "@/features/purchasing/schemas";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  const ctx = await requireApiContext("purchases.manage");
  const { id } = await context.params;
  const input = purchasePaymentSchema.parse(await readJson(request));
  const admin = createSupabaseAdminClient();
  const { data: purchase, error: lookupError } = await admin.from("purchases").select("id,branch_id").eq("tenant_id", ctx.tenantId).eq("id", id).maybeSingle();
  if (lookupError) throw lookupError;
  if (!purchase) throw new HttpError(404, "not_found", "Pembelian tidak ditemukan");
  assertBranchAccess(ctx, purchase.branch_id);
  const { data, error } = await admin.rpc("pay_purchase", {
    p_tenant: ctx.tenantId, p_actor: ctx.user.id, p_purchase_id: id, p_client_tx_id: input.clientTxId,
    p_payment_method_id: input.paymentMethodId, p_amount: input.amount, p_reference: input.reference ?? undefined,
  });
  if (error) throw mapDatabaseError(error);
  const duplicate = typeof data === "object" && data !== null && "duplicate" in data && data.duplicate === true;
  return NextResponse.json({ data }, { status: duplicate ? 200 : 201 });
});
