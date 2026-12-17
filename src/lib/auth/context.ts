import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { can, isPermission, type Permission, type PermissionSet } from "@/lib/permissions/permissions";
import { summarizeSubscription, type SubscriptionInfo } from "@/features/billing/subscription";
import { HttpError } from "@/lib/utils/http";
import { STAFF_SESSION_COOKIE, verifyStaffSession } from "@/lib/auth/staff-session";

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
  tenantSlug: string;
  memberships: TenantMembership[];
  permissions: PermissionSet;
  branches: BranchSummary[];
  activeBranchId: string | null;
  /** Null when the tenant has no subscription row yet (legacy data). */
  subscription: SubscriptionInfo | null;
}

/** A many-to-one embed may arrive as an object or a single-item array. */
function planFromEmbed(value: unknown): { code?: string; name?: string } | null {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== "object") return null;
  return row as { code?: string; name?: string };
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
    .select("tenant_id, status, all_branches, roles(name), tenants(id, name, slug, status), tenant_user_branches(branch_id)")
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

  const [{ data: perms, error: permError }, { data: branchRows, error: branchError }, { data: subRow }] = await Promise.all([
    supabase.rpc("my_permissions", { p_tenant_id: active.tenantId }),
    supabase.from("branches").select("id, name, code, status").eq("tenant_id", active.tenantId).eq("status", "active").order("name"),
    supabase
      .from("subscriptions")
      .select("status, current_period_end, plans(code, name)")
      .eq("tenant_id", active.tenantId)
      .maybeSingle(),
  ]);
  if (permError) throw permError;
  if (branchError) throw branchError;

  const permissions: PermissionSet = {
    isOwner: (perms ?? []).some((p) => p.is_owner),
    codes: new Set((perms ?? []).map((p) => p.permission_code).filter(isPermission)),
  };

  // Only branches the user may access
  const activeMembership = (rows ?? []).find((r) => r.tenant_id === active.tenantId);
  const allowedIds = new Set((activeMembership?.tenant_user_branches ?? []).map((b) => b.branch_id));
  const branches = (branchRows ?? [])
    .filter((b) => permissions.isOwner || activeMembership?.all_branches || allowedIds.has(b.id))
    .map((b) => ({ id: b.id, name: b.name, code: b.code }));

  const wantedBranch = cookieStore.get(BRANCH_COOKIE)?.value;
  const activeBranchId = branches.find((b) => b.id === wantedBranch)?.id ?? branches[0]?.id ?? null;

  // Subscription is a hint for the UI; the SQL gate remains the source of truth.
  const plan = planFromEmbed(subRow?.plans);
  const subscription = subRow?.current_period_end
    ? summarizeSubscription({
        status: subRow.status,
        periodEnd: subRow.current_period_end,
        planCode: plan?.code,
        planName: plan?.name,
      })
    : null;

  return {
    user,
    tenantId: active.tenantId,
    tenantName: active.tenantName,
    tenantSlug: active.slug,
    memberships,
    permissions,
    branches,
    activeBranchId,
    subscription,
  };
}

export const getTenantContext = cache(loadContext);

/** For Server Components / pages: redirects instead of throwing. */
export async function requirePageContext(permission?: Permission): Promise<TenantContext> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const sessionCookies = await cookies();
  // Email sessions are only for owner setup/recovery, never operational access.
  if (!verifyStaffSession(sessionCookies.get(STAFF_SESSION_COOKIE)?.value, user.id)) redirect("/staff-login");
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
  const sessionCookies = await cookies();
  if (!verifyStaffSession(sessionCookies.get(STAFF_SESSION_COOKIE)?.value, user.id)) {
    throw new HttpError(401, "pin_authentication_required", "Silakan masuk menggunakan username dan PIN.");
  }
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
