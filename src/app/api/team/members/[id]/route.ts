import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { apiHandler, mapDatabaseError, readJson } from "@/lib/utils/http";
import { memberAccessSchema } from "@/features/team/schemas";

export const dynamic = "force-dynamic";

/** Change a member's role, branch access or status (owner is protected in SQL). */
export const PATCH = apiHandler(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const id = z.uuid().parse((await params).id);
  const ctx = await requireApiContext("users.manage");
  const input = memberAccessSchema.parse(await readJson(request));
  const { error } = await createSupabaseAdminClient().rpc("update_member_access", {
    p_tenant: ctx.tenantId,
    p_actor: ctx.user.id,
    p_tenant_user_id: id,
    p_role_id: input.roleId,
    p_status: input.status,
    p_all_branches: input.allBranches,
    p_branch_ids: input.allBranches ? [] : input.branchIds,
  });
  if (error) throw mapDatabaseError(error);
  return NextResponse.json({ data: { id } });
});
