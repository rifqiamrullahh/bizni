import { can, isPermission, type Permission } from "../../domain/src/permissions";
import type { SqliteMigrationAdapter } from "./migrations";

export interface LocalAuthorizationInput {
  userId: string;
  tenantId: string;
  permission: Permission;
  branchId?: string | null;
}

export interface LocalAuthorizationContext {
  userId: string;
  tenantId: string;
  tenantUserId: string;
  roleId: string;
  isOwner: boolean;
  branchId: string | null;
}

/**
 * Resolves and enforces the local user's active tenant membership,
 * role permission, and optional branch scope. Call inside the same
 * transaction as the protected business operation.
 */
export async function assertLocalAuthorization(
  database: SqliteMigrationAdapter,
  input: LocalAuthorizationInput,
): Promise<LocalAuthorizationContext> {
  const rows = await database.query<{
    user_id: string;
    tenant_id: string;
    tenant_user_id: string;
    role_id: string;
    tenant_status: string;
    user_status: string;
    membership_status: string;
    all_branches: number;
    is_owner: number;
  }>(
    `SELECT p.id AS user_id, t.id AS tenant_id, tu.id AS tenant_user_id,
       tu.role_id, t.status AS tenant_status, p.status AS user_status,
       tu.status AS membership_status, tu.all_branches, r.is_owner
     FROM profiles p
     JOIN tenant_users tu ON tu.user_id = p.id
     JOIN tenants t ON t.id = tu.tenant_id
     JOIN roles r ON r.tenant_id = tu.tenant_id AND r.id = tu.role_id
     WHERE p.id = ? AND t.id = ? LIMIT 1;`,
    [input.userId, input.tenantId],
  );
  const membership = rows[0];
  if (!membership || membership.user_status !== "active" ||
      membership.membership_status !== "active" || membership.tenant_status !== "active") {
    throw new Error("Pengguna tidak memiliki akses aktif ke usaha ini.");
  }

  if (!isPermission(input.permission)) {
    throw new Error("Kode izin tidak dikenal.");
  }
  let grantedPermissions: Permission[] = [];
  if (membership.is_owner !== 1) {
    const permissions = await database.query<{ code: string }>(
      `SELECT rp.permission_code AS code
       FROM role_permissions rp
       WHERE rp.tenant_id = ? AND rp.role_id = ? AND rp.permission_code = ?
       LIMIT 1;`,
      [input.tenantId, membership.role_id, input.permission],
    );
    grantedPermissions = permissions
      .map((row) => row.code)
      .filter(isPermission);
  }
  if (!can({
    isOwner: membership.is_owner === 1,
    codes: new Set(grantedPermissions),
  }, input.permission)) {
    throw new Error("Anda tidak memiliki izin untuk melakukan tindakan ini.");
  }

  if (input.branchId) {
    const branches = await database.query<{ id: string }>(
      "SELECT id FROM branches WHERE tenant_id = ? AND id = ? AND status = 'active' LIMIT 1;",
      [input.tenantId, input.branchId],
    );
    if (!branches[0]) throw new Error("Cabang tidak ditemukan atau tidak aktif.");
    if (membership.all_branches !== 1) {
      const assignments = await database.query<{ branch_id: string }>(
        `SELECT tub.branch_id
         FROM tenant_user_branches tub
         WHERE tub.tenant_id = ? AND tub.tenant_user_id = ? AND tub.branch_id = ?
         LIMIT 1;`,
        [input.tenantId, membership.tenant_user_id, input.branchId],
      );
      if (!assignments[0]) throw new Error("Anda tidak memiliki akses ke cabang ini.");
    }
  }

  return {
    userId: membership.user_id,
    tenantId: membership.tenant_id,
    tenantUserId: membership.tenant_user_id,
    roleId: membership.role_id,
    isOwner: membership.is_owner === 1,
    branchId: input.branchId ?? null,
  };
}
