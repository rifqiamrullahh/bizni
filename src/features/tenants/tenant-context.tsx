"use client";
import { createContext, useContext, useMemo } from "react";
import { can, type Permission, type PermissionSet } from "@/lib/permissions/permissions";
import type { SubscriptionInfo } from "@/features/billing/subscription";

export interface ClientTenantContext {
  userId: string;
  userEmail: string;
  userName: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  memberships: { tenantId: string; tenantName: string; roleName: string }[];
  isOwner: boolean;
  permissions: Permission[];
  branches: { id: string; name: string; code: string }[];
  activeBranchId: string | null;
  subscription: SubscriptionInfo | null;
}

interface Value extends ClientTenantContext {
  can: (permission: Permission) => boolean;
  activeBranch: { id: string; name: string; code: string } | null;
}

const Ctx = createContext<Value | null>(null);

export function TenantProvider({ value, children }: { value: ClientTenantContext; children: React.ReactNode }) {
  const memo = useMemo<Value>(() => {
    const set: PermissionSet = { isOwner: value.isOwner, codes: new Set(value.permissions) };
    return {
      ...value,
      can: (p) => can(set, p),
      activeBranch: value.branches.find((b) => b.id === value.activeBranchId) ?? null,
    };
  }, [value]);
  return <Ctx.Provider value={memo}>{children}</Ctx.Provider>;
}

export function useTenant(): Value {
  const value = useContext(Ctx);
  if (!value) throw new Error("useTenant must be used inside TenantProvider");
  return value;
}
