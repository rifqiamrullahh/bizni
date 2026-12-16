import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { apiHandler, HttpError, mapDatabaseError, readJson } from "@/lib/utils/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const PATCH = apiHandler(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const id = z.uuid().parse((await params).id);
  const ctx = await requireApiContext("users.manage");
  const input = z.object({ pin: z.string().regex(/^\d{6}$/) }).parse(await readJson(request));
  const admin = createSupabaseAdminClient();
  const { data: member } = await admin.from("tenant_users").select("id,roles(is_owner)").eq("tenant_id", ctx.tenantId).eq("id", id).maybeSingle();
  if (!member || (Array.isArray(member.roles) ? member.roles[0]?.is_owner : member.roles?.is_owner)) {
    throw new HttpError(404, "staff_not_found", "Karyawan tidak ditemukan");
  }
  const { error } = await admin.rpc("reset_staff_pin", {
    p_tenant_id: ctx.tenantId,
    p_tenant_user_id: id,
    p_pin: input.pin,
  });
  if (error) throw mapDatabaseError(error);
  await admin.from("audit_logs").insert({ tenant_id: ctx.tenantId, actor_id: ctx.user.id, action: "update", entity_type: "staff_accounts", entity_id: id, new_data: { pin_reset: true } });
  return NextResponse.json({ data: { id, updated: true } });
});
