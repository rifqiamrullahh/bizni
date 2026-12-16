import "server-only";
import type { TenantContext } from "@/lib/auth/context";
import type { ClientTenantContext } from "./tenant-context";

export function toClientContext(ctx: TenantContext): ClientTenantContext {
  const meta = ctx.user.user_metadata as { full_name?: unknown } | undefined;
  return {
    userId: ctx.user.id,
    userEmail: ctx.user.email ?? "",
    userName: typeof meta?.full_name === "string" ? meta.full_name : (ctx.user.email ?? ""),
    tenantId: ctx.tenantId,
    tenantName: ctx.tenantName,
    tenantSlug: ctx.tenantSlug,
    memberships: ctx.memberships.map((m) => ({ tenantId: m.tenantId, tenantName: m.tenantName, roleName: m.roleName })),
    isOwner: ctx.permissions.isOwner,
    permissions: [...ctx.permissions.codes],
    branches: ctx.branches,
    activeBranchId: ctx.activeBranchId,
    subscription: ctx.subscription,
  };
}
