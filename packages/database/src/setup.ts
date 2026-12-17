import type { SqliteMigrationAdapter } from "./migrations";

export interface LocalBusinessSetupInput {
  tenantId: string;
  tenantName: string;
  businessType?: string;
  profileId: string;
  username: string;
  fullName: string;
  phone?: string | null;
  passwordHash: string;
  pinHash: string;
  recoverySecretHash: string;
  roleId: string;
  tenantUserId: string;
  branchId: string;
  branchCode: string;
  branchName: string;
  branchAddress?: string | null;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  storeName?: string;
  themeColor?: string;
  paymentMethodIds: {
    cash: string;
    transfer: string;
    qris: string;
  };
  createdAt: string;
}

export interface LocalBusinessSetupResult {
  tenantId: string;
  profileId: string;
  branchId: string;
  warehouseId: string;
}

function required(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${field} wajib diisi.`);
  return normalized;
}

export async function isBizniInitialized(database: SqliteMigrationAdapter): Promise<boolean> {
  const rows = await database.query<{ count: number }>(
    "SELECT COUNT(*) AS count FROM tenants;",
  );
  return Number(rows[0]?.count ?? 0) > 0;
}

/**
 * Creates the first local business, owner account, branch, warehouse,
 * permissions, and default payment methods as one indivisible operation.
 * Password hashing is deliberately delegated to a platform-neutral
 * credential provider; only a salted hash may be passed to this function.
 */
export async function setupLocalBusiness(
  database: SqliteMigrationAdapter,
  input: LocalBusinessSetupInput,
): Promise<LocalBusinessSetupResult> {
  const tenantName = required(input.tenantName, "Nama usaha");
  const username = required(input.username, "Username").toLowerCase();
  const fullName = required(input.fullName, "Nama pemilik");
  const passwordHash = required(input.passwordHash, "Hash kata sandi");
  const pinHash = required(input.pinHash, "Hash PIN");
  const recoverySecretHash = required(input.recoverySecretHash, "Hash file pemulihan");
  if (!/^[0-9a-f]{64}$/i.test(recoverySecretHash)) throw new Error("Hash file pemulihan tidak valid.");
  const branchCode = required(input.branchCode, "Kode cabang").toUpperCase();
  const branchName = required(input.branchName, "Nama cabang");
  const warehouseCode = required(input.warehouseCode, "Kode gudang").toUpperCase();
  const warehouseName = required(input.warehouseName, "Nama gudang");
  const storeName = required(input.storeName ?? tenantName, "Nama toko");

  if (username.length < 3 || username.length > 60) throw new Error("Username harus 3–60 karakter.");
  if (branchCode.length > 12 || !/^[A-Z0-9-]+$/.test(branchCode)) {
    throw new Error("Kode cabang hanya boleh berisi huruf kapital, angka, dan tanda hubung.");
  }
  if (warehouseCode.length > 16) throw new Error("Kode gudang maksimal 16 karakter.");
  if (!/^#[0-9a-f]{6}$/i.test(input.themeColor ?? "#2563EB")) {
    throw new Error("Warna tema harus menggunakan format hex #RRGGBB.");
  }
  if (new Set(Object.values(input.paymentMethodIds)).size !== 3) {
    throw new Error("ID metode pembayaran harus berbeda.");
  }

  return database.transaction(async () => {
    if (await isBizniInitialized(database)) {
      throw new Error("Bizni sudah memiliki data usaha. Proses setup awal tidak dapat diulang.");
    }

    await database.query(
      "INSERT INTO tenants (id, name, business_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING id;",
      [input.tenantId, tenantName, input.businessType?.trim() || "retail", input.createdAt, input.createdAt],
    );
    await database.query(
      `INSERT INTO profiles (
        id, username, full_name, phone, password_hash, pin_hash, status, is_super_admin, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', 0, ?, ?) RETURNING id;`,
      [input.profileId, username, fullName, input.phone?.trim() || null, passwordHash, pinHash, input.createdAt, input.createdAt],
    );

    await database.query(
      `INSERT INTO account_recovery (user_id, secret_hash, updated_at) VALUES (?, ?, ?) RETURNING user_id;`,
      [input.profileId, recoverySecretHash, input.createdAt],
    );

    await database.query(
      `INSERT INTO roles (
        id, tenant_id, code, name, description, is_owner, is_system, created_at, updated_at
      ) VALUES (?, ?, 'owner', 'Pemilik', 'Pemilik usaha dengan seluruh hak akses', 1, 1, ?, ?) RETURNING id;`,
      [input.roleId, input.tenantId, input.createdAt, input.createdAt],
    );
    await database.query(
      "INSERT INTO role_permissions (tenant_id, role_id, permission_code) SELECT ?, ?, code FROM permissions;",
      [input.tenantId, input.roleId],
    );
    await database.query(
      `INSERT INTO tenant_users (
        id, tenant_id, user_id, role_id, status, all_branches, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'active', 1, ?, ?) RETURNING id;`,
      [input.tenantUserId, input.tenantId, input.profileId, input.roleId, input.createdAt, input.createdAt],
    );

    await database.query(
      `INSERT INTO branches (
        id, tenant_id, code, name, address, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?) RETURNING id;`,
      [input.branchId, input.tenantId, branchCode, branchName, input.branchAddress?.trim() || null, input.createdAt, input.createdAt],
    );
    await database.query(
      `INSERT INTO tenant_user_branches (tenant_id, tenant_user_id, branch_id)
       VALUES (?, ?, ?) RETURNING tenant_user_id;`,
      [input.tenantId, input.tenantUserId, input.branchId],
    );
    await database.query(
      `INSERT INTO warehouses (
        id, tenant_id, branch_id, code, name, is_default, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, 'active', ?, ?) RETURNING id;`,
      [input.warehouseId, input.tenantId, input.branchId, warehouseCode, warehouseName, input.createdAt, input.createdAt],
    );
    await database.query(
      "INSERT INTO store_settings (tenant_id, store_name, theme_color, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING tenant_id;",
      [input.tenantId, storeName, input.themeColor ?? "#2563EB", input.createdAt, input.createdAt],
    );

    const methods = [
      [input.paymentMethodIds.cash, "cash", "Tunai"],
      [input.paymentMethodIds.transfer, "transfer", "Transfer"],
      [input.paymentMethodIds.qris, "qris", "QRIS"],
    ] as const;
    for (const [id, type, name] of methods) {
      await database.query(
        "INSERT INTO payment_methods (id, tenant_id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;",
        [id, input.tenantId, type, name, input.createdAt, input.createdAt],
      );
    }

    return {
      tenantId: input.tenantId,
      profileId: input.profileId,
      branchId: input.branchId,
      warehouseId: input.warehouseId,
    };
  });
}
