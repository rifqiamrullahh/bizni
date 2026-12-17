import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const migration = (name: string) =>
  readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");

describe("SQLite receivables and loyalty migration", () => {
  let db: DatabaseSync | undefined;
  afterEach(() => db?.close());

  function setup() {
    db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON;");
    for (const name of [
      "./0001_local_foundation.sql",
      "./0002_catalog_inventory.sql",
      "./0003_sales.sql",
      "./0004_sales_returns.sql",
      "./0005_purchasing.sql",
      "./0006_receivables_loyalty.sql",
    ]) db.exec(migration(name));

    const ts = "2026-12-17T00:00:00.000Z";
    db.prepare("INSERT INTO tenants(id, name, created_at, updated_at) VALUES (?, ?, ?, ?)")
      .run("tenant-1", "Toko Contoh", ts, ts);
    db.prepare("INSERT INTO profiles(id, username, full_name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("user-1", "kasir01", "Kasir Satu", "test-hash", ts, ts);
    db.prepare("INSERT INTO branches(id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("branch-1", "tenant-1", "PST", "Pusat", ts, ts);
    db.prepare("INSERT INTO warehouses(id, tenant_id, branch_id, code, name, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)")
      .run("warehouse-1", "tenant-1", "branch-1", "UTAMA", "Gudang Utama", ts, ts);
    db.prepare("INSERT INTO customers(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run("customer-1", "tenant-1", "Pelanggan Satu", ts, ts);
    db.prepare("INSERT INTO payment_methods(id, tenant_id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("payment-1", "tenant-1", "transfer", "Transfer Bank", ts, ts);
    db.prepare(`INSERT INTO sales(
      id, tenant_id, client_tx_id, invoice_number, branch_id, warehouse_id,
      cashier_id, customer_id, status, payment_status, subtotal, taxable_amount,
      grand_total, paid_amount, due_amount, due_date, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', 'unpaid', ?, ?, ?, 0, ?, ?, ?)`)
      .run("sale-1", "tenant-1", "sale-tx-1", "INV-0001", "branch-1", "warehouse-1",
        "user-1", "customer-1", 10000, 10000, 10000, 10000, "2026-12-31", ts);
    return { db, ts };
  }

  it("creates and settles a receivable while updating the source sale", () => {
    const { db: database, ts } = setup();
    database.prepare(`INSERT INTO receivables(
      id, tenant_id, customer_id, sale_id, branch_id, original_amount, due_date, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("receivable-1", "tenant-1", "customer-1", "sale-1", "branch-1", 10000, "2026-12-31", ts, ts);
    database.prepare(`INSERT INTO receivable_payments(
      id, tenant_id, receivable_id, payment_method_id, client_tx_id,
      amount, paid_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("rp-1", "tenant-1", "receivable-1", "payment-1", "rp-tx-1", 4000, ts, "user-1");

    expect(database.prepare("SELECT paid_amount, balance, status FROM receivables WHERE id = 'receivable-1'").get())
      .toEqual({ paid_amount: 4000, balance: 6000, status: "partial" });
    expect(database.prepare("SELECT paid_amount, due_amount, payment_status FROM sales WHERE id = 'sale-1'").get())
      .toEqual({ paid_amount: 4000, due_amount: 6000, payment_status: "partial" });

    database.prepare(`INSERT INTO receivable_payments(
      id, tenant_id, receivable_id, payment_method_id, client_tx_id,
      amount, paid_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("rp-2", "tenant-1", "receivable-1", "payment-1", "rp-tx-2", 6000, ts, "user-1");
    expect(database.prepare("SELECT balance, status FROM receivables WHERE id = 'receivable-1'").get())
      .toEqual({ balance: 0, status: "paid" });
    expect(database.prepare("SELECT due_amount, payment_status FROM sales WHERE id = 'sale-1'").get())
      .toEqual({ due_amount: 0, payment_status: "paid" });
  });

  it("rejects receivable overpayment and protects payment history", () => {
    const { db: database, ts } = setup();
    database.prepare(`INSERT INTO receivables(
      id, tenant_id, customer_id, sale_id, branch_id, original_amount, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("receivable-1", "tenant-1", "customer-1", "sale-1", "branch-1", 10000, ts, ts);
    expect(() => database.prepare(`INSERT INTO receivable_payments(
      id, tenant_id, receivable_id, payment_method_id, client_tx_id,
      amount, paid_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("rp-1", "tenant-1", "receivable-1", "payment-1", "rp-tx-1", 11000, ts, "user-1"))
      .toThrow(/melebihi saldo/);
  });

  it("applies loyalty earn and redeem transactions to the customer balance", () => {
    const { db: database, ts } = setup();
    database.prepare(`INSERT INTO loyalty_transactions(
      id, tenant_id, customer_id, type, points, balance_after, created_by, created_at
    ) VALUES (?, ?, ?, 'earn', ?, ?, ?, ?)`)
      .run("lt-1", "tenant-1", "customer-1", 10, 10, "user-1", ts);
    database.prepare(`INSERT INTO loyalty_transactions(
      id, tenant_id, customer_id, type, points, balance_after, created_by, created_at
    ) VALUES (?, ?, ?, 'redeem', ?, ?, ?, ?)`)
      .run("lt-2", "tenant-1", "customer-1", -3, 7, "user-1", ts);
    database.prepare(`INSERT INTO loyalty_redemptions(
      id, tenant_id, customer_id, sale_id, loyalty_transaction_id, points, value_amount, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("lr-1", "tenant-1", "customer-1", "sale-1", "lt-2", 3, 300, ts);

    expect(database.prepare("SELECT points_balance FROM customers WHERE id = 'customer-1'").get())
      .toEqual({ points_balance: 7 });
    expect(() => database.prepare(`INSERT INTO loyalty_transactions(
      id, tenant_id, customer_id, type, points, balance_after, created_at
    ) VALUES (?, ?, ?, 'redeem', ?, ?, ?)`)
      .run("lt-3", "tenant-1", "customer-1", -8, -1, ts))
      .toThrow(/Saldo poin pelanggan tidak konsisten/);
    expect(() => database.prepare("DELETE FROM loyalty_transactions WHERE id = 'lt-1'").run())
      .toThrow(/tidak dapat dihapus/);
  });
});
