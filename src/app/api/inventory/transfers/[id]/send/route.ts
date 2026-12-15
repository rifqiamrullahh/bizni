import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, mapDatabaseError } from "@/lib/utils/http";

export const dynamic = "force-dynamic";
export const POST = apiHandler(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const id = z.uuid().parse((await params).id);
  const ctx = await requireApiContext("inventory.manage", request.headers.get("x-tenant-id"));
  await rateLimit(`transfer:send:${ctx.user.id}`, 20, 60_000);
  const { data, error } = await createSupabaseAdminClient().rpc("send_stock_transfer", {
    p_tenant: ctx.tenantId, p_actor: ctx.user.id, p_transfer: id,
  });
  if (error) throw mapDatabaseError(error);
  return NextResponse.json({ data: { movementsCreated: data } });
});
