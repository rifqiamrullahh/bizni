import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const migration = (name: string) =>
  readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");

describe("SQLite sales and cash migration", () => {
  let db: DatabaseSync | undefined;
  afterEach(() => db?.close());

  function setup() {
    db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec(migration("./0001_local_foundation.sql"));
    db.exec(migration("./0002_catalog_inventory.sql"));
    db.exec(migration("./0003_sales.sql"));
    db.exec(migration("./0004_sales_returns.sql"));

    const ts = "2026-12-17T00:00:00.000Z";
    db.prepare(
      "INSERT INTO tenants(id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
    ).run("tenant-1", "Toko Contoh", ts, ts);
    db.prepare(
      "INSERT INTO profiles(id, username, full_name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("user-1", "kasir01", "Kasir Satu", "test-hash", ts, ts);
    db.prepare(
      "INSERT INTO branches(id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("branch-1", "tenant-1", "PST", "Pusat", ts, ts);
    db.prepare(
      "INSERT INTO warehouses(id, tenant_id, branch_id, code, name, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)",
    ).run("warehouse-1", "tenant-1", "branch-1", "UTAMA", "Gudang Utama", ts, ts);
    db.prepare(
      "INSERT INTO products(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ).run("product-1", "tenant-1", "Beras", ts, ts);
    db.prepare(
      "INSERT INTO product_variants(id, tenant_id, product_id, sku, sell_price, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run("variant-1", "tenant-1", "product-1", "BR-001", 10000, ts, ts);
    db.prepare(
      "INSERT INTO payment_methods(id, tenant_id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("payment-1", "tenant-1", "cash", "Tunai", ts, ts);
    db.prepare(
      "INSERT INTO customers(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ).run("customer-1", "tenant-1", "Pelanggan Satu", ts, ts);
    return { db, ts };
  }

  function insertSale(database: DatabaseSync, ts: string, overrides: Record<string, string | number> = {}) {
    const values = {
      id: "sale-1",
      tenant_id: "tenant-1",
      client_tx_id: "client-tx-1",
      invoice_number: "INV-20261217-0001",
      branch_id: "branch-1",
      warehouse_id: "warehouse-1",
      cashier_id: "user-1",
      customer_id: null,
      cash_session_id: null,
      status: "completed",
      payment_status: "paid",
      subtotal: 10000,
      taxable_amount: 10000,
      grand_total: 10000,
      paid_amount: 10000,
      created_at: ts,
      ...overrides,
    };
    database.prepare(
      `INSERT INTO sales (
        id, tenant_id, client_tx_id, invoice_number, branch_id, warehouse_id,
        cashier_id, customer_id, cash_session_id, status, payment_status, subtotal,
        taxable_amount, grand_total, paid_amount, created_at
      ) VALUES (
        @id, @tenant_id, @client_tx_id, @invoice_number, @branch_id, @warehouse_id,
        @cashier_id, @customer_id, @cash_session_id, @status, @payment_status, @subtotal,
        @taxable_amount, @grand_total, @paid_amount, @created_at
      )`,
    ).run({ ...values, created_at: ts });
  }

  it("creates a sale, item, and payment while preserving integer money and milli-quantity", () => {
    const { db: database, ts } = setup();
    insertSale(database, ts);
    database.prepare(
      `INSERT INTO sale_items (
        id, tenant_id, sale_id, variant_id, product_name, sku, quantity_milli,
        unit_price, unit_cost, line_subtotal, discount_amount, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run("item-1", "tenant-1", "sale-1", "variant-1", "Beras", "BR-001", 1500, 10000, 8000, 15000, 0, 15000);
    database.prepare(
      `INSERT INTO sale_payments (
        id, tenant_id, sale_id, payment_method_id, type, amount, tendered, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run("sale-payment-1", "tenant-1", "sale-1", "payment-1", "cash", 10000, 10000, ts);

    expect(database.prepare("SELECT grand_total, paid_amount FROM sales WHERE id = 'sale-1'").get())
      .toEqual({ grand_total: 10000, paid_amount: 10000 });
    expect(database.prepare("SELECT quantity_milli, line_total FROM sale_items WHERE id = 'item-1'").get())
      .toEqual({ quantity_milli: 1500, line_total: 15000 });
    expect(database.prepare("SELECT amount FROM sale_payments WHERE id = 'sale-payment-1'").get())
      .toEqual({ amount: 10000 });
  });

  it("rejects a sale whose warehouse belongs to a different branch", () => {
    const { db: database, ts } = setup();
    database.prepare(
      "INSERT INTO branches(id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run("branch-2", "tenant-1", "CBG", "Cabang", ts, ts);
    database.prepare(
      "INSERT INTO warehouses(id, tenant_id, branch_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run("warehouse-2", "tenant-1", "branch-2", "CABANG", "Gudang Cabang", ts, ts);

    expect(() => insertSale(database, ts, { warehouse_id: "warehouse-2" }))
      .toThrow(/Gudang penjualan tidak sesuai/);
  });

  it("requires the cash session to be open and match the sale branch and cashier", () => {
    const { db: database, ts } = setup();
    database.prepare(
      `INSERT INTO cash_sessions(id, tenant_id, branch_id, cashier_id, opened_at)
       VALUES ('cash-1', 'tenant-1', 'branch-1', 'user-1', ?)`,
    ).run(ts);
    insertSale(database, ts, { cash_session_id: "cash-1" });

    expect(() => insertSale(database, ts, {
      id: "sale-2",
      client_tx_id: "client-tx-2",
      invoice_number: "INV-20261217-0002",
      cash_session_id: "missing-session",
    })).toThrow();
  });

  it("prevents changes to financial identity and append-only payment and cash ledgers", () => {
    const { db: database, ts } = setup();
    insertSale(database, ts);
    database.prepare(
      "INSERT INTO sale_payments(id, tenant_id, sale_id, payment_method_id, type, amount, tendered, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("sp-1", "tenant-1", "sale-1", "payment-1", "cash", 10000, 10000, ts);
    database.prepare(
      "INSERT INTO cash_sessions(id, tenant_id, branch_id, cashier_id, opened_at) VALUES (?, ?, ?, ?, ?)",
    ).run("cash-1", "tenant-1", "branch-1", "user-1", ts);
    database.prepare(
      "INSERT INTO cash_movements(id, tenant_id, cash_session_id, type, amount, reason, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).run("cm-1", "tenant-1", "cash-1", "cash_in", 5000, "Modal awal tambahan", "user-1", ts);

    expect(() => database.prepare("UPDATE sales SET grand_total = 1 WHERE id = 'sale-1'").run()).toThrow(/tidak dapat diubah/);
    expect(() => database.prepare("DELETE FROM sale_payments WHERE id = 'sp-1'").run()).toThrow(/append-only/);
    expect(() => database.prepare("UPDATE cash_movements SET amount = 1 WHERE id = 'cm-1'").run()).toThrow(/append-only/);
  });


  function insertSaleItem(database: DatabaseSync, quantity = 2000) {
    database.prepare(
      `INSERT INTO sale_items (
        id, tenant_id, sale_id, variant_id, product_name, sku, quantity_milli,
        unit_price, unit_cost, line_subtotal, discount_amount, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run("item-return-1", "tenant-1", "sale-1", "variant-1", "Beras", "BR-001", quantity, 10000, 8000, quantity * 10, 0, quantity * 10);
  }

  it("records a return, restores stock through the ledger, and updates returned quantity", () => {
    const { db: database, ts } = setup();
    insertSale(database, ts);
    insertSaleItem(database);
    database.prepare(
      `INSERT INTO sale_returns (
        id, tenant_id, sale_id, return_number, branch_id, warehouse_id,
        refund_amount, reason, restock, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run("return-1", "tenant-1", "sale-1", "RET-0001", "branch-1", "warehouse-1", 10000, "Barang tidak sesuai", "user-1", ts);
    database.prepare(
      `INSERT INTO sale_return_items (
        id, tenant_id, sale_return_id, sale_item_id, variant_id, quantity_milli, refund_amount
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run("return-item-1", "tenant-1", "return-1", "item-return-1", "variant-1", 1000, 10000);

    expect(database.prepare("SELECT returned_quantity_milli FROM sale_items WHERE id = 'item-return-1'").get())
      .toEqual({ returned_quantity_milli: 1000 });
    expect(database.prepare("SELECT status FROM sales WHERE id = 'sale-1'").get())
      .toEqual({ status: "partially_returned" });
    expect(database.prepare("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1' AND variant_id = 'variant-1'").get())
      .toEqual({ quantity_milli: 1000 });
    expect(database.prepare("SELECT movement_type FROM stock_movements WHERE reference_id = 'return-1'").get())
      .toEqual({ movement_type: "sale_return" });
    expect(() => database.prepare("DELETE FROM stock_movements WHERE reference_id = 'return-1'").run())
      .toThrow(/append-only/);
    expect(() => database.prepare("UPDATE stock_movements SET quantity_milli = 1 WHERE reference_id = 'return-1'").run())
      .toThrow(/append-only/);
    expect(() => database.prepare("UPDATE sale_return_items SET refund_amount = 0 WHERE id = 'return-item-1'").run())
      .toThrow(/append-only/);
  });

  it("rejects return quantities above the remaining sold quantity", () => {
    const { db: database, ts } = setup();
    insertSale(database, ts);
    insertSaleItem(database, 1000);
    database.prepare(
      `INSERT INTO sale_returns (
        id, tenant_id, sale_id, return_number, branch_id, warehouse_id,
        refund_amount, reason, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run("return-1", "tenant-1", "sale-1", "RET-0001", "branch-1", "warehouse-1", 10000, "Retur", "user-1", ts);

    expect(() => database.prepare(
      `INSERT INTO sale_return_items (
        id, tenant_id, sale_return_id, sale_item_id, variant_id, quantity_milli, refund_amount
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run("return-item-1", "tenant-1", "return-1", "item-return-1", "variant-1", 1500, 10000))
      .toThrow(/jumlah retur melebihi/);
  });

  it("voids a completed sale only with audit metadata and restores sold stock", () => {
    const { db: database, ts } = setup();
    insertSale(database, ts);
    insertSaleItem(database, 2500);

    database.prepare(
      "UPDATE sales SET status = 'voided', voided_at = ?, voided_by = ?, void_reason = ? WHERE id = 'sale-1'",
    ).run(ts, "user-1", "Salah input");

    expect(database.prepare("SELECT status FROM sales WHERE id = 'sale-1'").get())
      .toEqual({ status: "voided" });
    expect(database.prepare("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1' AND variant_id = 'variant-1'").get())
      .toEqual({ quantity_milli: 2500 });
    expect(database.prepare("SELECT movement_type FROM stock_movements WHERE reference_id = 'sale-1'").get())
      .toEqual({ movement_type: "sale_void" });
    expect(() => database.prepare(
      "UPDATE sales SET void_reason = 'Diubah' WHERE id = 'sale-1'",
    ).run()).toThrow(/Metadata pembatalan/);
    expect(() => database.prepare(
      "UPDATE sales SET status = 'completed' WHERE id = 'sale-1'",
    ).run()).toThrow(/tidak dapat dibatalkan/);
  });

  it("rejects duplicate client transaction IDs within a tenant", () => {
    const { db: database, ts } = setup();
    insertSale(database, ts);
    expect(() => insertSale(database, ts, {
      id: "sale-2",
      invoice_number: "INV-20261217-0002",
    })).toThrow();
  });
});
