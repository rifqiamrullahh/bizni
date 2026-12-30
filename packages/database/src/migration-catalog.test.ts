import { setupLocalBusiness } from "./setup";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { initializeBizniDatabase, loadSqliteMigrations } from "./migration-catalog";
import { NodeSqliteAdapter } from "./node-sqlite";

describe("Bizni SQLite migration catalog", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  it("upgrades version 22 without discarding existing suspended carts",async()=>{
    database=new NodeSqliteAdapter(":memory:");
    const migrations=loadSqliteMigrations();
    await applyMigrations(database,migrations.slice(0,22));
    await setupLocalBusiness(database, {
      tenantId: "tenant-stock", tenantName: "Toko Stok",
      profileId: "owner-stock", username: "Pemilik Stok", fullName: "Pemilik Stok",
      passwordHash: "pbkdf2-sha256$test-salt$test-digest",
      pinHash: "pbkdf2-sha256-pin$test-salt$test-digest",
      recoverySecretHash: "b".repeat(64), roleId: "role-owner-stock",
      tenantUserId: "tenant-user-stock", branchId: "branch-stock",
      branchCode: "pst", branchName: "Toko Utama",
      warehouseId: "warehouse-stock", warehouseCode: "utama", warehouseName: "Gudang Utama",
      paymentMethodIds: { cash: "cash-stock", transfer: "transfer-stock", qris: "qris-stock" },
      createdAt: "2026-12-20T00:00:00.000Z",
    });
    await database.exec(`INSERT INTO suspended_carts(id,tenant_id,branch_id,created_by,label,lines_json,created_at,updated_at)
      VALUES('old-cart','tenant-stock','branch-stock','owner-stock','Pesanan lama','[{"variantId":"v1","quantityMilli":1000}]','2026-12-20','2026-12-20')`);
    const old=await database.query("SELECT * FROM suspended_carts");
    expect((await applyMigrations(database,migrations)).applied).toEqual([23, 24, 25]);
    expect(await database.query("SELECT * FROM suspended_carts")).toEqual(old);
    expect(await database.query("PRAGMA foreign_key_check")).toEqual([]);
  });
  it("loads all ordered migration files and applies them idempotently", async () => {
    database = new NodeSqliteAdapter(":memory:");
    const migrations = loadSqliteMigrations();
    expect(migrations.map((migration) => migration.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]);

    const first = await initializeBizniDatabase(database, () => "2026-12-17T00:00:00.000Z");
    const second = await initializeBizniDatabase(database);

    expect(first).toEqual({ currentVersion: 25, applied: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25] });
    expect(second).toEqual({ currentVersion: 25, applied: [] });
    expect(await database.query<{ count: number }>("SELECT COUNT(*) AS count FROM schema_migrations;"))
      .toEqual([{ count: 25 }]);
    expect(await database.query<{ foreign_keys: number }>("PRAGMA foreign_keys;"))
      .toEqual([{ foreign_keys: 1 }]);
  });
});
