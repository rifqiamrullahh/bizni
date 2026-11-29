import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { apiHandler, HttpError } from "@/lib/utils/http";

export const dynamic = "force-dynamic";

/** Revoke a pending invitation. */
export const DELETE = apiHandler(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const id = z.uuid().parse((await params).id);
  const ctx = await requireApiContext("users.manage");
  const { data, error } = await createSupabaseAdminClient()
    .from("tenant_invitations")
    .update({ revoked_at: new Date().toISOString() })
    .eq("tenant_id", ctx.tenantId)
    .eq("id", id)
    .is("accepted_at", null)
    .select("id");
  if (error) throw error;
  if (!data?.length) throw new HttpError(404, "not_found", "Undangan tidak ditemukan atau sudah diterima");
  return NextResponse.json({ data: { id } });
});
