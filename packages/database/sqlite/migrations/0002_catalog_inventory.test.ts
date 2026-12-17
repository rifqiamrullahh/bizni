import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const foundation = readFileSync(
  fileURLToPath(new URL("./0001_local_foundation.sql", import.meta.url)),
  "utf8",
);
const catalogInventory = readFileSync(
  fileURLToPath(new URL("./0002_catalog_inventory.sql", import.meta.url)),
  "utf8",
);

describe("SQLite catalog and inventory migration", () => {
  let db: DatabaseSync | undefined;
  afterEach(() => db?.close());

  it("creates catalog records and maintains stock balances from the movement ledger", () => {
    db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec(foundation);
    db.exec(catalogInventory);

    const timestamp = "2026-12-17T00:00:00.000Z";
    db.prepare(
      "INSERT INTO tenants(id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
    ).run("tenant-1", "Toko Contoh", timestamp, timestamp);
    db.prepare(
      "INSERT INTO branches(id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("branch-1", "tenant-1", "PST", "Pusat", timestamp, timestamp);
    db.prepare(
      "INSERT INTO warehouses(id, tenant_id, branch_id, code, name, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)",
    ).run("warehouse-1", "tenant-1", "branch-1", "UTAMA", "Gudang Utama", timestamp, timestamp);
    db.prepare(
      "INSERT INTO products(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ).run("product-1", "tenant-1", "Beras Premium", timestamp, timestamp);
    db.prepare(
      "INSERT INTO product_variants(id, tenant_id, product_id, sku, sell_price, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run("variant-1", "tenant-1", "product-1", "BR-001", 15000, timestamp, timestamp);

    const movement = db.prepare(
      `INSERT INTO stock_movements (
        id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
        quantity_milli, reference_type, reference_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'inventory_test', ?, ?)`,
    );
    movement.run("movement-1", "tenant-1", "branch-1", "warehouse-1", "variant-1", "initial", 12500, "ref-1", timestamp);
    movement.run("movement-2", "tenant-1", "branch-1", "warehouse-1", "variant-1", "sale", -2500, "ref-2", timestamp);

    expect(
      db.prepare("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = ? AND variant_id = ?")
        .get("warehouse-1", "variant-1"),
    ).toEqual({ quantity_milli: 10000 });
    expect(
      db.prepare("SELECT balance_after_milli FROM stock_movements WHERE id = ?").get("movement-1"),
    ).toEqual({ balance_after_milli: 12500 });
    expect(
      db.prepare("SELECT balance_after_milli FROM stock_movements WHERE id = ?").get("movement-2"),
    ).toEqual({ balance_after_milli: 10000 });
  });

  it("rejects stock movement when warehouse does not belong to the stated branch", () => {
    db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec(foundation);
    db.exec(catalogInventory);

    const timestamp = "2026-12-17T00:00:00.000Z";
    db.prepare("INSERT INTO tenants(id, name, created_at, updated_at) VALUES (?, ?, ?, ?)").run("tenant-1", "Toko Contoh", timestamp, timestamp);
    db.prepare("INSERT INTO branches(id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run("branch-1", "tenant-1", "PST", "Pusat", timestamp, timestamp);
    db.prepare("INSERT INTO branches(id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run("branch-2", "tenant-1", "CBG", "Cabang", timestamp, timestamp);
    db.prepare("INSERT INTO warehouses(id, tenant_id, branch_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run("warehouse-1", "tenant-1", "branch-1", "UTAMA", "Gudang Utama", timestamp, timestamp);
    db.prepare("INSERT INTO products(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run("product-1", "tenant-1", "Produk", timestamp, timestamp);
    db.prepare("INSERT INTO product_variants(id, tenant_id, product_id, sku, sell_price, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run("variant-1", "tenant-1", "product-1", "SKU-1", 1000, timestamp, timestamp);

    expect(() => db!.prepare(
      `INSERT INTO stock_movements (
        id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
        quantity_milli, reference_type, reference_id, created_at
      ) VALUES ('movement-1', 'tenant-1', 'branch-2', 'warehouse-1', 'variant-1', 'initial', 1000, 'initial', 'ref-1', ?)`,
    ).run(timestamp)).toThrow(/Gudang tidak berada/);
  });

  it("rejects duplicate active SKUs within one tenant", () => {
    db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec(foundation);
    db.exec(catalogInventory);

    const timestamp = "2026-12-17T00:00:00.000Z";
    db.prepare("INSERT INTO tenants(id, name, created_at, updated_at) VALUES (?, ?, ?, ?)").run("tenant-1", "Toko Contoh", timestamp, timestamp);
    db.prepare("INSERT INTO products(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run("product-1", "tenant-1", "Produk", timestamp, timestamp);
    const insertVariant = db.prepare("INSERT INTO product_variants(id, tenant_id, product_id, sku, sell_price, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
    insertVariant.run("variant-1", "tenant-1", "product-1", "SKU-1", 1000, timestamp, timestamp);
    expect(() => insertVariant.run("variant-2", "tenant-1", "product-1", "sku-1", 2000, timestamp, timestamp)).toThrow();
  });
});
