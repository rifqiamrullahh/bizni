import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TeamView } from "@/features/team/components/team-view";

export const metadata: Metadata = { title: "Karyawan" };

export default async function TeamPage() {
  const ctx = await requirePageContext("users.manage");
  const supabase = await createSupabaseServerClient();
  const [members, roles, invitations, permissions] = await Promise.all([
    supabase
      .from("tenant_users")
      .select("id, user_id, role_id, status, all_branches, profiles(full_name), roles(name, is_owner), tenant_user_branches(branch_id)")
      .eq("tenant_id", ctx.tenantId)
      .order("created_at"),
    supabase.from("roles").select("id, name, code, is_owner, is_system, role_permissions(permission_code)").eq("tenant_id", ctx.tenantId).order("is_owner", { ascending: false }).order("name"),
    supabase
      .from("tenant_invitations")
      .select("id, email, expires_at, created_at, roles(name)")
      .eq("tenant_id", ctx.tenantId)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
    supabase.from("permissions").select("code, module, description").order("module").order("code"),
  ]);
  for (const r of [members, roles, invitations, permissions]) if (r.error) throw new Error(r.error.message);

  return (
    <TeamView
      members={(members.data ?? []).map((m) => ({
        id: m.id,
        userId: m.user_id,
        name: m.profiles?.full_name ?? "",
        roleId: m.role_id,
        roleName: m.roles?.name ?? "",
        isOwner: m.roles?.is_owner ?? false,
        status: m.status,
        allBranches: m.all_branches,
        branchIds: m.tenant_user_branches.map((b) => b.branch_id),
      }))}
      roles={(roles.data ?? []).map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code,
        isOwner: r.is_owner,
        isSystem: r.is_system,
        permissions: r.role_permissions.map((p) => p.permission_code),
      }))}
      invitations={(invitations.data ?? []).map((i) => ({ id: i.id, email: i.email, roleName: i.roles?.name ?? "", expiresAt: i.expires_at, createdAt: i.created_at }))}
      permissions={permissions.data ?? []}
    />
  );
}
