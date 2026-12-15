import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { assertBranchAccess, requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, mapDatabaseError, readJson } from "@/lib/utils/http";

export const dynamic = "force-dynamic";
const schema = z.object({
  fromBranchId: z.uuid(),
  fromWarehouseId: z.uuid(),
  toBranchId: z.uuid(),
  toWarehouseId: z.uuid(),
  note: z.string().trim().max(300).optional(),
  items: z.array(z.object({
    variantId: z.uuid(),
    quantity: z.number().positive().max(1_000_000).refine((v) => Math.abs(Math.round(v * 1000) - v * 1000) < 1e-7),
  }).strict()).min(1).max(1000),
}).strict();

export const POST = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("inventory.manage", request.headers.get("x-tenant-id"));
  await rateLimit(`transfer:create:${ctx.user.id}`, 20, 60_000);
  const input = schema.parse(await readJson(request));
  assertBranchAccess(ctx, input.fromBranchId);
  assertBranchAccess(ctx, input.toBranchId);
  const code = `TRF-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const { data, error } = await createSupabaseAdminClient().rpc("create_stock_transfer", {
    p_tenant: ctx.tenantId, p_actor: ctx.user.id,
    p_from_branch: input.fromBranchId, p_from_warehouse: input.fromWarehouseId,
    p_to_branch: input.toBranchId, p_to_warehouse: input.toWarehouseId,
    p_code: code, p_items: input.items, ...(input.note ? { p_note: input.note } : {}),
  });
  if (error) throw mapDatabaseError(error);
  return NextResponse.json({ data: { id: data, code } }, { status: 201 });
});
