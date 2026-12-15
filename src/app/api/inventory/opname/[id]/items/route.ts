import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, mapDatabaseError, readJson } from "@/lib/utils/http";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };
const schema = z.object({
  counts: z.array(z.object({ variantId: z.uuid(), countedQty: z.number().min(0).max(1_000_000).refine((v) => Math.abs(Math.round(v * 1000) - v * 1000) < 1e-7, "Maksimal 3 angka desimal") }).strict()).max(5000),
}).strict();

export const PUT = apiHandler(async (request: Request, { params }: Params) => {
  const id = z.uuid().parse((await params).id);
  const ctx = await requireApiContext("inventory.manage", request.headers.get("x-tenant-id"));
  await rateLimit(`opname:counts:${ctx.user.id}`, 30, 60_000);
  const input = schema.parse(await readJson(request));
  const { data, error } = await createSupabaseAdminClient().rpc("update_stock_opname_counts", {
    p_tenant: ctx.tenantId, p_actor: ctx.user.id, p_opname: id, p_counts: input.counts,
  });
  if (error) throw mapDatabaseError(error);
  return NextResponse.json({ data: { updated: data } });
});
