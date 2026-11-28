import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { can, isPermission, type Permission, type PermissionSet } from "@/lib/permissions/permissions";
import { HttpError } from "@/lib/utils/http";

export const TENANT_COOKIE = "kp_tenant";
export const BRANCH_COOKIE = "kp_branch";

export interface TenantMembership {
  tenantId: string;
  tenantName: string;
  slug: string;
  roleName: string;
}

export interface BranchSummary {
  id: string;
  name: string;
  code: string;
}

export interface TenantContext {
  user: User;
  tenantId: string;
  tenantName: string;
  memberships: TenantMembership[];
  permissions: PermissionSet;
  branches: BranchSummary[];
  activeBranchId: string | null;
}

/** Verified user (validates JWT with Supabase Auth). */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user;
});

async function loadContext(requestedTenantId?: string | null): Promise<TenantContext | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createSupabaseServerClient();

  const { data: rows, error } = await supabase
    .from("tenant_users")
    .select("tenant_id, status, roles(name), tenants(id, name, slug, status)")
    .eq("user_id", user.id)
    .eq("status", "active");
  if (error) throw error;

  const memberships: TenantMembership[] = (rows ?? [])
    .filter((r) => r.tenants?.status === "active")
    .map((r) => ({
      tenantId: r.tenant_id,
      tenantName: r.tenants?.name ?? "",
      slug: r.tenants?.slug ?? "",
      roleName: r.roles?.name ?? "",
    }));
  if (memberships.length === 0) return null;

  const cookieStore = await cookies();
  const wanted = requestedTenantId ?? cookieStore.get(TENANT_COOKIE)?.value;
  const active = memberships.find((m) => m.tenantId === wanted) ?? memberships[0]!;

  const [{ data: perms, error: permError }, { data: branchRows, error: branchError }] = await Promise.all([
    supabase.rpc("my_permissions", { p_tenant_id: active.tenantId }),
    supabase.from("branches").select("id, name, code, status").eq("tenant_id", active.tenantId).eq("status", "active").order("name"),
  ]);
  if (permError) throw permError;
  if (branchError) throw branchError;

  const permissions: PermissionSet = {
    isOwner: (perms ?? []).some((p) => p.is_owner),
    codes: new Set((perms ?? []).map((p) => p.permission_code).filter(isPermission)),
  };

  // Only branches the user may access
  const { data: tu } = await supabase
    .from("tenant_users")
    .select("id, all_branches, tenant_user_branches(branch_id)")
    .eq("tenant_id", active.tenantId)
    .eq("user_id", user.id)
    .single();
  const allowedIds = new Set((tu?.tenant_user_branches ?? []).map((b) => b.branch_id));
  const branches = (branchRows ?? [])
    .filter((b) => permissions.isOwner || tu?.all_branches || allowedIds.has(b.id))
    .map((b) => ({ id: b.id, name: b.name, code: b.code }));

  const wantedBranch = cookieStore.get(BRANCH_COOKIE)?.value;
  const activeBranchId = branches.find((b) => b.id === wantedBranch)?.id ?? branches[0]?.id ?? null;

  return {
    user,
    tenantId: active.tenantId,
    tenantName: active.tenantName,
    memberships,
    permissions,
    branches,
    activeBranchId,
  };
}

export const getTenantContext = cache(loadContext);

/** For Server Components / pages: redirects instead of throwing. */
export async function requirePageContext(permission?: Permission): Promise<TenantContext> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const ctx = await getTenantContext();
  if (!ctx) redirect("/onboarding");
  if (permission && !can(ctx.permissions, permission)) redirect("/forbidden");
  return ctx;
}

/**
 * For Route Handlers / Server Actions. Tenant may be given explicitly
 * (e.g. X-Tenant-Id header from the sync engine) but membership is ALWAYS
 * re-verified against the database.
 */
export async function requireApiContext(permission?: Permission, tenantId?: string | null): Promise<TenantContext> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "unauthenticated", "Silakan login terlebih dahulu");
  const ctx = await loadContext(tenantId);
  if (!ctx || (tenantId && ctx.tenantId !== tenantId)) {
    throw new HttpError(403, "forbidden", "Anda bukan anggota usaha ini");
  }
  if (permission && !can(ctx.permissions, permission)) {
    throw new HttpError(403, "forbidden", "Anda tidak memiliki hak akses untuk tindakan ini");
  }
  return ctx;
}

export function assertBranchAccess(ctx: TenantContext, branchId: string): void {
  if (!ctx.branches.some((b) => b.id === branchId)) {
    throw new HttpError(403, "forbidden", "Anda tidak memiliki akses ke cabang ini");
  }
}
