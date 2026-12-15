import { NextResponse } from "next/server";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { apiHandler, readJson } from "@/lib/utils/http";
import { supplierCreateSchema } from "@/features/purchasing/schemas";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("purchases.manage");
  const input = supplierCreateSchema.parse(await readJson(request));
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("suppliers").insert({
    tenant_id: ctx.tenantId,
    name: input.name,
    phone: input.phone ?? null,
    contact_name: input.contactName ?? null,
    address: input.address ?? null,
    payment_term_days: input.paymentTermDays,
  }).select("id,name,phone").single();
  if (error) throw error;
  return NextResponse.json({ data }, { status: 201 });
});
