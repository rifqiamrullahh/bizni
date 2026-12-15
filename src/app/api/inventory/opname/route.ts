import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { assertBranchAccess, requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, HttpError, mapDatabaseError, readJson } from "@/lib/utils/http";

export const dynamic = "force-dynamic";
const schema = z.object({ branchId: z.uuid(), note: z.string().trim().max(300).optional() });

export const POST = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("inventory.manage", request.headers.get("x-tenant-id"));
  await rateLimit(`opname:create:${ctx.user.id}`, 20, 60_000);
  const input = schema.parse(await readJson(request));
  assertBranchAccess(ctx, input.branchId);
  const admin = createSupabaseAdminClient();
  const { data: warehouse, error: warehouseError } = await admin
    .from("warehouses").select("id")
    .eq("tenant_id", ctx.tenantId).eq("branch_id", input.branchId)
    .eq("is_default", true).eq("status", "active").maybeSingle();
  if (warehouseError) throw mapDatabaseError(warehouseError);
  if (!warehouse) throw new HttpError(400, "no_warehouse", "Cabang belum memiliki gudang aktif");
  const code = `OPN-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const { data, error } = await admin.rpc("create_stock_opname", {
    p_tenant: ctx.tenantId, p_actor: ctx.user.id, p_branch: input.branchId,
    p_warehouse: warehouse.id, p_code: code, ...(input.note ? { p_note: input.note } : {}),
  });
  if (error) throw mapDatabaseError(error);
  return NextResponse.json({ data: { id: data, code } }, { status: 201 });
});
