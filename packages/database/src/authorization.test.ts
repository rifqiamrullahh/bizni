import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { setupLocalBusiness } from "./setup";
import { assertLocalAuthorization } from "./authorization";

describe("local authorization guard", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  async function createDatabase() {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    await setupLocalBusiness(database, {
      tenantId: "tenant-1",
      tenantName: "Toko Contoh",
      profileId: "owner-1",
      username: "pemilik",
      fullName: "Pemilik",
      passwordHash: "hash",
      pinHash: "pbkdf2-sha256-pin$test-salt$test-digest",
      recoverySecretHash: "a".repeat(64),
      roleId: "role-owner",
      tenantUserId: "membership-owner",
      branchId: "branch-1",
      branchCode: "PST",
      branchName: "Cabang Utama",
      warehouseId: "warehouse-1",
      warehouseCode: "UTAMA",
      warehouseName: "Gudang Utama",
      paymentMethodIds: { cash: "cash", transfer: "transfer", qris: "qris" },
      createdAt: "2026-12-17T10:00:00.000Z",
    });
  }

  async function addLimitedUser() {
    await database!.query(
      `INSERT INTO profiles (id, username, full_name, password_hash, status, created_at, updated_at)
       VALUES ('staff-1', 'staff', 'Staf', 'hash', 'active', '2026-12-17', '2026-12-17');`,
    );
    await database!.query(
      `INSERT INTO roles (id, tenant_id, code, name, is_owner, is_system, created_at, updated_at)
       VALUES ('role-staff', 'tenant-1', 'staff', 'Staf', 0, 0, '2026-12-17', '2026-12-17');`,
    );
    await database!.query(
      `INSERT INTO tenant_users (id, tenant_id, user_id, role_id, status, all_branches, created_at, updated_at)
       VALUES ('membership-staff', 'tenant-1', 'staff-1', 'role-staff', 'active', 0, '2026-12-17', '2026-12-17');`,
    );
    await database!.query(
      `INSERT INTO tenant_user_branches (tenant_id, tenant_user_id, branch_id)
       VALUES ('tenant-1', 'membership-staff', 'branch-1');`,
    );
    await database!.query(
      `INSERT INTO role_permissions (tenant_id, role_id, permission_code)
       VALUES ('tenant-1', 'role-staff', 'products.view');`,
    );
  }

  it("allows an active owner and returns a resolved authorization context", async () => {
    await createDatabase();
    await expect(assertLocalAuthorization(database!, {
      userId: "owner-1", tenantId: "tenant-1", permission: "sales.create", branchId: "branch-1",
    })).resolves.toMatchObject({
      userId: "owner-1", tenantId: "tenant-1", isOwner: true, branchId: "branch-1",
    });
  });

  it("enforces role permissions and assigned branch scope", async () => {
    await createDatabase();
    await addLimitedUser();
    await expect(assertLocalAuthorization(database!, {
      userId: "staff-1", tenantId: "tenant-1", permission: "products.view", branchId: "branch-1",
    })).resolves.toMatchObject({ isOwner: false, roleId: "role-staff" });
    await expect(assertLocalAuthorization(database!, {
      userId: "staff-1", tenantId: "tenant-1", permission: "sales.create",
    })).rejects.toThrow(/tidak memiliki izin/);
    await expect(assertLocalAuthorization(database!, {
      userId: "staff-1", tenantId: "tenant-1", permission: "products.view", branchId: "branch-unknown",
    })).rejects.toThrow(/Cabang tidak ditemukan/);
  });

  it("rejects permission codes outside the shared domain catalogue", async () => {
    await createDatabase();
    await expect(assertLocalAuthorization(database!, {
      userId: "owner-1", tenantId: "tenant-1", permission: "platform.super_admin" as never,
    })).rejects.toThrow(/Kode izin tidak dikenal/);
  });

  it("rejects disabled users, disabled memberships, and suspended tenants", async () => {
    await createDatabase();
    await addLimitedUser();
    await database!.query("UPDATE profiles SET status = 'disabled' WHERE id = 'staff-1';");
    await expect(assertLocalAuthorization(database!, {
      userId: "staff-1", tenantId: "tenant-1", permission: "products.view",
    })).rejects.toThrow(/akses aktif/);

    await database!.query("UPDATE profiles SET status = 'active' WHERE id = 'staff-1';");
    await database!.query("UPDATE tenant_users SET status = 'disabled' WHERE id = 'membership-staff';");
    await expect(assertLocalAuthorization(database!, {
      userId: "staff-1", tenantId: "tenant-1", permission: "products.view",
    })).rejects.toThrow(/akses aktif/);

    await database!.query("UPDATE tenant_users SET status = 'active' WHERE id = 'membership-staff';");
    await database!.query("UPDATE tenants SET status = 'suspended' WHERE id = 'tenant-1';");
    await expect(assertLocalAuthorization(database!, {
      userId: "staff-1", tenantId: "tenant-1", permission: "products.view",
    })).rejects.toThrow(/akses aktif/);
  });
});
