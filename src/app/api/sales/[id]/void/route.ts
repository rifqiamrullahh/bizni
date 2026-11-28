import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, mapDatabaseError, readJson } from "@/lib/utils/http";
import { voidRequestSchema } from "@/features/sales/schemas";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const saleId = z.uuid().parse(id);
  const ctx = await requireApiContext("sales.void", request.headers.get("x-tenant-id"));
  await rateLimit(`void:${ctx.user.id}`, 20, 60_000);
  const { reason } = voidRequestSchema.parse(await readJson(request));

  const { data, error } = await createSupabaseAdminClient().rpc("void_sale", {
    p_tenant: ctx.tenantId,
    p_actor: ctx.user.id,
    p_sale_id: saleId,
    p_reason: reason,
  });
  if (error) throw mapDatabaseError(error);
  return NextResponse.json({ data });
});
