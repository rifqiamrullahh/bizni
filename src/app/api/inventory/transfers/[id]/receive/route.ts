import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, mapDatabaseError, readJson } from "@/lib/utils/http";

export const dynamic = "force-dynamic";
const schema = z.object({
  received: z.array(z.object({
    variantId: z.uuid(),
    receivedQuantity: z.number().min(0).max(1_000_000).refine((v) => Math.abs(Math.round(v * 1000) - v * 1000) < 1e-7),
  }).strict()).min(1).max(1000),
}).strict();

export const POST = apiHandler(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const id = z.uuid().parse((await params).id);
  const ctx = await requireApiContext("inventory.manage", request.headers.get("x-tenant-id"));
  await rateLimit(`transfer:receive:${ctx.user.id}`, 20, 60_000);
  const input = schema.parse(await readJson(request));
  const { data, error } = await createSupabaseAdminClient().rpc("receive_stock_transfer", {
    p_tenant: ctx.tenantId, p_actor: ctx.user.id, p_transfer: id, p_received: input.received,
  });
  if (error) throw mapDatabaseError(error);
  return NextResponse.json({ data });
});
