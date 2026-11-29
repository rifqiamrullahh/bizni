import { NextResponse } from "next/server";
import { requireApiContext } from "@/lib/auth/context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { apiHandler, HttpError, readJson } from "@/lib/utils/http";
import { inviteSchema } from "@/features/team/schemas";
import { createInvitationToken } from "@/features/team/tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const POST = apiHandler(async (request: Request) => {
  const ctx = await requireApiContext("users.manage");
  await rateLimit(`invite:${ctx.user.id}`, 20, 60 * 60_000);
  const input = inviteSchema.parse(await readJson(request));
  const admin = createSupabaseAdminClient();

  const [{ data: role }, { data: branches }] = await Promise.all([
    admin.from("roles").select("id, is_owner").eq("tenant_id", ctx.tenantId).eq("id", input.roleId).maybeSingle(),
    input.branchIds.length
      ? admin.from("branches").select("id").eq("tenant_id", ctx.tenantId).in("id", input.branchIds)
      : Promise.resolve({ data: [] as { id: string }[] }),
  ]);
  if (!role || role.is_owner) throw new HttpError(400, "invalid_role", "Role tidak valid");
  if ((branches ?? []).length !== input.branchIds.length) throw new HttpError(400, "invalid_branch", "Cabang tidak valid");

  const { token, hash } = createInvitationToken();
  const { data: invitation, error } = await admin
    .from("tenant_invitations")
    .insert({
      tenant_id: ctx.tenantId,
      email: input.email,
      role_id: input.roleId,
      all_branches: input.allBranches,
      branch_ids: input.allBranches ? [] : input.branchIds,
      token_hash: hash,
      invited_by: ctx.user.id,
    })
    .select("id, expires_at")
    .single();
  if (error || !invitation) throw new HttpError(500, "invite_failed", "Gagal membuat undangan");

  const inviteUrl = `${publicEnv.NEXT_PUBLIC_APP_URL}/invite/${token}`;
  // New users receive Supabase's invitation email; existing users get the link shared manually.
  const { error: mailError } = await admin.auth.admin.inviteUserByEmail(input.email, {
    redirectTo: `${publicEnv.NEXT_PUBLIC_APP_URL}/auth/callback?next=${encodeURIComponent(`/invite/${token}`)}`,
    data: { invited_to_tenant: ctx.tenantId },
  });

  return NextResponse.json({ data: { id: invitation.id, inviteUrl, expiresAt: invitation.expires_at, emailSent: !mailError } }, { status: 201 });
});
