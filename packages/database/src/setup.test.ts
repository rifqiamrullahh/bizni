import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { isBizniInitialized, setupLocalBusiness, type LocalBusinessSetupInput } from "./setup";
import { authenticateLocalUser } from "./auth";
import { hashLocalPassword } from "./credentials";

describe("first-run local business setup", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  async function createDatabase() {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
  }

  function input(overrides: Partial<LocalBusinessSetupInput> = {}): LocalBusinessSetupInput {
    return {
      tenantId: "tenant-1",
      tenantName: "Toko Contoh",
      profileId: "owner-1",
      username: "Pemilik",
      fullName: "Pemilik Toko",
      passwordHash: "pbkdf2-sha256$test-salt$test-digest",
      pinHash: "pbkdf2-sha256-pin$test-salt$test-digest",
      recoverySecretHash: "a".repeat(64),
      roleId: "role-owner",
      tenantUserId: "tenant-user-1",
      branchId: "branch-1",
      branchCode: "pst",
      branchName: "Toko Utama",
      warehouseId: "warehouse-1",
      warehouseCode: "utama",
      warehouseName: "Gudang Utama",
      paymentMethodIds: { cash: "pm-cash", transfer: "pm-transfer", qris: "pm-qris" },
      createdAt: "2026-12-17T10:00:00.000Z",
      ...overrides,
    };
  }

  it("creates owner, permissions, branch, warehouse, settings, and payment methods", async () => {
    await createDatabase();
    expect(await isBizniInitialized(database!)).toBe(false);
    expect(await setupLocalBusiness(database!, input())).toEqual({
      tenantId: "tenant-1",
      profileId: "owner-1",
      branchId: "branch-1",
      warehouseId: "warehouse-1",
    });
    expect(await isBizniInitialized(database!)).toBe(true);
    expect(await database!.query("SELECT code FROM roles WHERE tenant_id = 'tenant-1';"))
      .toEqual([{ code: "owner" }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM role_permissions WHERE tenant_id = 'tenant-1';"))
      .toEqual([{ count: 27 }]);
    expect(await database!.query("SELECT code, is_default FROM warehouses WHERE tenant_id = 'tenant-1';"))
      .toEqual([{ code: "UTAMA", is_default: 1 }]);
    expect(await database!.query("SELECT pin_hash FROM profiles WHERE id = 'owner-1';"))
      .toEqual([{ pin_hash: "pbkdf2-sha256-pin$test-salt$test-digest" }]);
    expect(await database!.query("SELECT user_id, secret_hash, failed_attempts FROM account_recovery WHERE user_id = 'owner-1';"))
      .toEqual([{ user_id: "owner-1", secret_hash: "a".repeat(64), failed_attempts: 0 }]);
    expect(await database!.query("SELECT type, name FROM payment_methods WHERE tenant_id = 'tenant-1' ORDER BY type;"))
      .toEqual([{ type: "cash", name: "Tunai" }, { type: "qris", name: "QRIS" }, { type: "transfer", name: "Transfer" }]);
  });

  it("registers an owner and authenticates the account using only the local SQLite database", async () => {
    await createDatabase();
    const passwordHash = await hashLocalPassword("BizniOffline#2026");
    await setupLocalBusiness(database!, input({ passwordHash }));

    await expect(authenticateLocalUser(database!, "PEMILIK", "BizniOffline#2026"))
      .resolves.toMatchObject({ id: "owner-1", username: "pemilik", fullName: "Pemilik Toko" });
    await expect(authenticateLocalUser(database!, "pemilik", "password-salah"))
      .resolves.toBeNull();

    expect(await database!.query("SELECT COUNT(*) AS count FROM tenant_users WHERE user_id = 'owner-1' AND status = 'active';"))
      .toEqual([{ count: 1 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM branches WHERE tenant_id = 'tenant-1' AND status = 'active';"))
      .toEqual([{ count: 1 }]);
  });

  it("prevents repeated setup and rolls back all data on failure", async () => {
    await createDatabase();
    await setupLocalBusiness(database!, input());
    await expect(setupLocalBusiness(database!, input({ tenantId: "tenant-2", username: "owner2" })))
      .rejects.toThrow(/sudah memiliki data usaha/);
    expect(await database!.query("SELECT COUNT(*) AS count FROM tenants;"))
      .toEqual([{ count: 1 }]);
  });

  it("rejects invalid inputs before writing any records", async () => {
    await createDatabase();
    await expect(setupLocalBusiness(database!, input({ branchCode: "kode cabang" })))
      .rejects.toThrow(/Kode cabang/);
    expect(await isBizniInitialized(database!)).toBe(false);
  });

  it("rolls back setup if a later insert violates a database constraint", async () => {
    await createDatabase();
    await expect(setupLocalBusiness(database!, input({
      paymentMethodIds: { cash: "same", transfer: "same", qris: "pm-qris" },
    }))).rejects.toThrow(/ID metode pembayaran/);
    expect(await database!.query("SELECT COUNT(*) AS count FROM tenants;"))
      .toEqual([{ count: 0 }]);
  });
});
