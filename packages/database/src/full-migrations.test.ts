import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { NodeSqliteAdapter } from "./node-sqlite";
import { readSqliteMigrations } from "./migration-files";
import { setupLocalBusiness } from "./setup";

describe("full local SQLite schema", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  it("loads and applies all numbered migrations idempotently", async () => {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    const migrations = await readSqliteMigrations(directory);

    const first = await applyMigrations(database, migrations, () => "2026-12-17T00:00:00.000Z");
    const second = await applyMigrations(database, migrations);

    expect(first.currentVersion).toBe(25);
    expect(first.applied).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]);
    expect(second).toEqual({ currentVersion: 25, applied: [] });
    expect(await database.query("SELECT version FROM schema_migrations ORDER BY version;"))
      .toEqual([{ version: 1 }, { version: 2 }, { version: 3 }, { version: 4 }, { version: 5 }, { version: 6 }, { version: 7 }, { version: 8 }, { version: 9 }, { version: 10 }, { version: 11 }, { version: 12 }, { version: 13 }, { version: 14 }, { version: 15 }, { version: 16 }, { version: 17 }, { version: 18 }, { version: 19 }, { version: 20 }, { version: 21 }, { version: 22 }, { version: 23 }, { version: 24 }, { version: 25 }]);
  });

  it("keeps stock movements append-only while allowing the projection trigger to set the initial balance", async () => {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    const migrations = await readSqliteMigrations(directory);
    await applyMigrations(database, migrations.filter(m => m.version <= 23));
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
    await database.exec("INSERT INTO products (id,tenant_id,name,created_at,updated_at) VALUES ('product-stock','tenant-stock','Produk Stok','2026-12-20','2026-12-20');");
    await database.exec("INSERT INTO product_variants (id,tenant_id,product_id,sku,name,sell_price,created_at,updated_at) VALUES ('variant-stock','tenant-stock','product-stock','SKU-STOCK','Default',1000,'2026-12-20','2026-12-20');");
    await database.exec(`INSERT INTO stock_movements (id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,reference_type,reference_id,created_by,created_at)
      VALUES ('movement-stock','tenant-stock','branch-stock','warehouse-stock','variant-stock','initial',1000,'test','seed','owner-stock','2026-12-20');`);
    const oversell = `INSERT INTO stock_movements (id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,reference_type,reference_id,created_by,created_at)
      VALUES ('sale-stock','tenant-stock','branch-stock','warehouse-stock','variant-stock','sale',-2000,'sale','sale-test','owner-stock','2026-12-20');`;
    await database.exec("UPDATE store_settings SET allow_negative_stock=1 WHERE tenant_id='tenant-stock'");
    await expect(database.exec(oversell)).rejects.toThrow(/tidak boleh menjadi negatif/);
    expect((await applyMigrations(database, migrations)).applied).toEqual([24, 25]);
    expect(await database.query("SELECT balance_after_milli FROM stock_movements WHERE id='movement-stock';"))
      .toEqual([{ balance_after_milli: 1000 }]);
    await expect(database.exec("UPDATE stock_movements SET note='diubah' WHERE id='movement-stock';"))
      .rejects.toThrow(/append-only/);
    await expect(database.exec("DELETE FROM stock_movements WHERE id='movement-stock';"))
      .rejects.toThrow(/append-only/);
    expect(await database.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-stock' AND variant_id='variant-stock';"))
      .toEqual([{ quantity_milli: 1000 }]);
    await expect(database.exec(`INSERT INTO stock_movements (id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,reference_type,reference_id,created_by,created_at)
      VALUES ('movement-oversell','tenant-stock','branch-stock','warehouse-stock','variant-stock','sale',-1001,'test','oversell','owner-stock','2026-12-20');`))
      .rejects.toThrow(/tidak boleh menjadi negatif/);
    expect(await database.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-stock' AND variant_id='variant-stock';"))
      .toEqual([{ quantity_milli: 1000 }]);
    await expect(database.exec(oversell.replace("'sale',-2000", "'adjustment_out',-2000"))).rejects.toThrow(/tidak boleh menjadi negatif/);
    await database.exec(oversell);
    expect(await database.query("SELECT quantity_milli FROM stock_balances WHERE variant_id='variant-stock'")).toEqual([{quantity_milli:-1000}]);
    await database.exec("UPDATE store_settings SET allow_negative_stock=0 WHERE tenant_id='tenant-stock'");
    await expect(database.exec(oversell.replace("sale-stock", "another-sale"))).rejects.toThrow(/tidak boleh menjadi negatif/);
    expect(await database.query("PRAGMA foreign_key_check")).toEqual([]);
  });
});
