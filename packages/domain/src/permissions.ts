/** Shared permission catalogue for all Bizni clients and the local host. */
export const PERMISSIONS = [
  "dashboard.view",
  "pos.access",
  "sales.create",
  "sales.view",
  "sales.discount",
  "sales.void",
  "sales.return",
  "sales.credit",
  "products.view",
  "products.manage",
  "inventory.view",
  "inventory.manage",
  "purchases.view",
  "purchases.manage",
  "customers.view",
  "customers.create",
  "customers.manage",
  "loyalty.manage",
  "receivables.view",
  "receivables.manage",
  "cash.manage",
  "reports.view",
  "branches.manage",
  "users.manage",
  "roles.manage",
  "settings.manage",
  "audit.view",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

export interface PermissionSet {
  isOwner: boolean;
  codes: ReadonlySet<Permission>;
}

export function can(
  set: PermissionSet | null | undefined,
  permission: Permission,
): boolean {
  if (!set) return false;
  return set.isOwner || set.codes.has(permission);
}

export function canAny(
  set: PermissionSet | null | undefined,
  permissions: readonly Permission[],
): boolean {
  return permissions.some((permission) => can(set, permission));
}
