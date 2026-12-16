import type { Metadata } from "next";
import { requirePageContext } from "@/lib/auth/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TeamView } from "@/features/team/components/team-view";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Karyawan" };

export default async function TeamPage() {
  const ctx = await requirePageContext("users.manage");
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const [members, roles, permissions, staffAccounts] = await Promise.all([
    supabase
      .from("tenant_users")
      .select("id, user_id, role_id, status, all_branches, profiles(full_name), roles(name, is_owner), tenant_user_branches(branch_id)")
      .eq("tenant_id", ctx.tenantId)
      .order("created_at"),
    supabase.from("roles").select("id, name, code, is_owner, is_system, role_permissions(permission_code)").eq("tenant_id", ctx.tenantId).order("is_owner", { ascending: false }).order("name"),
    supabase.from("permissions").select("code, module, description").order("module").order("code"),
    admin.from("staff_accounts").select("tenant_user_id, username").eq("tenant_id", ctx.tenantId),
  ]);
  for (const r of [members, roles, permissions, staffAccounts]) if (r.error) throw new Error(r.error.message);

  const usernames = new Map((staffAccounts.data ?? []).map((account) => [account.tenant_user_id, account.username]));

  return (
    <TeamView
      members={(members.data ?? []).map((m) => ({
        id: m.id,
        userId: m.user_id,
        name: m.profiles?.full_name ?? "",
        username: usernames.get(m.id) ?? null,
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
      permissions={permissions.data ?? []}
    />
  );
}
