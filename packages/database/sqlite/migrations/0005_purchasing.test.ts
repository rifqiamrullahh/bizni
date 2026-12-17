import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const migration = (name: string) =>
  readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");

describe("SQLite purchasing migration", () => {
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
    db.prepare("INSERT INTO products(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run("product-1", "tenant-1", "Beras", ts, ts);
    db.prepare("INSERT INTO product_variants(id, tenant_id, product_id, sku, sell_price, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run("variant-1", "tenant-1", "product-1", "BR-001", 15000, ts, ts);
    db.prepare("INSERT INTO suppliers(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run("supplier-1", "tenant-1", "Supplier Beras", ts, ts);
    db.prepare("INSERT INTO payment_methods(id, tenant_id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run("payment-1", "tenant-1", "transfer", "Transfer Bank", ts, ts);
    db.prepare(`INSERT INTO purchases(
      id, tenant_id, supplier_id, branch_id, warehouse_id, client_tx_id,
      po_number, status, order_date, subtotal, grand_total, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ordered', ?, ?, ?, ?, ?)`)
      .run("purchase-1", "tenant-1", "supplier-1", "branch-1", "warehouse-1",
        "purchase-tx-1", "PO-0001", ts.slice(0, 10), 20000, 20000, ts, ts);
    db.prepare(`INSERT INTO purchase_items(
      id, tenant_id, purchase_id, variant_id, quantity_milli, unit_cost, line_total
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run("purchase-item-1", "tenant-1", "purchase-1", "variant-1", 2000, 10000, 20000);
    return { db, ts };
  }

  function receive(database: DatabaseSync, ts: string, receiptId: string, txId: string, qty: number) {
    database.prepare(`INSERT INTO purchase_receipts(
      id, tenant_id, purchase_id, client_tx_id, received_at, received_by
    ) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(receiptId, "tenant-1", "purchase-1", txId, ts, "user-1");
    database.prepare(`INSERT INTO purchase_receipt_items(
      id, tenant_id, receipt_id, purchase_item_id, quantity_milli, unit_cost
    ) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(`receipt-item-${receiptId}`, "tenant-1", receiptId, "purchase-item-1", qty, 10000);
  }

  it("receives goods partially and fully, updating stock exactly once per receipt", () => {
    const { db: database, ts } = setup();
    receive(database, ts, "receipt-1", "receipt-tx-1", 1000);
    expect(database.prepare("SELECT status FROM purchases WHERE id = 'purchase-1'").get())
      .toEqual({ status: "partially_received" });
    expect(database.prepare("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1' AND variant_id = 'variant-1'").get())
      .toEqual({ quantity_milli: 1000 });

    receive(database, ts, "receipt-2", "receipt-tx-2", 1000);
    expect(database.prepare("SELECT status FROM purchases WHERE id = 'purchase-1'").get())
      .toEqual({ status: "received" });
    expect(database.prepare("SELECT received_quantity_milli FROM purchase_items WHERE id = 'purchase-item-1'").get())
      .toEqual({ received_quantity_milli: 2000 });
    expect(database.prepare("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1' AND variant_id = 'variant-1'").get())
      .toEqual({ quantity_milli: 2000 });
  });

  it("rejects receiving more than ordered and keeps receipt ledger append-only", () => {
    const { db: database, ts } = setup();
    receive(database, ts, "receipt-1", "receipt-tx-1", 2000);
    expect(() => receive(database, ts, "receipt-2", "receipt-tx-2", 1))
      .toThrow(/Penerimaan melebihi/);
    expect(() => database.prepare("DELETE FROM purchase_receipts WHERE id = 'receipt-1'").run())
      .toThrow(/append-only/);
  });

  it("returns only received goods, reduces stock, and updates supplier balance", () => {
    const { db: database, ts } = setup();
    receive(database, ts, "receipt-1", "receipt-tx-1", 2000);
    database.prepare(`INSERT INTO purchase_returns(
      id, tenant_id, purchase_id, client_tx_id, return_number, warehouse_id,
      total_amount, reason, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("return-1", "tenant-1", "purchase-1", "return-tx-1", "RTB-0001",
        "warehouse-1", 5000, "Kemasan rusak", "user-1", ts);
    database.prepare(`INSERT INTO purchase_return_items(
      id, tenant_id, purchase_return_id, purchase_item_id, variant_id, quantity_milli, amount
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run("return-item-1", "tenant-1", "return-1", "purchase-item-1", "variant-1", 500, 5000);

    expect(database.prepare("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1' AND variant_id = 'variant-1'").get())
      .toEqual({ quantity_milli: 1500 });
    expect(database.prepare("SELECT returned_amount FROM purchases WHERE id = 'purchase-1'").get())
      .toEqual({ returned_amount: 5000 });
    expect(database.prepare("SELECT movement_type, quantity_milli FROM stock_movements WHERE reference_id = 'return-1'").get())
      .toEqual({ movement_type: "purchase_return", quantity_milli: -500 });
    expect(() => database.prepare("UPDATE purchase_return_items SET amount = 1 WHERE id = 'return-item-1'").run())
      .toThrow(/append-only/);
  });

  it("rejects return quantity beyond received quantity and stock on hand", () => {
    const { db: database, ts } = setup();
    receive(database, ts, "receipt-1", "receipt-tx-1", 500);
    database.prepare(`INSERT INTO purchase_returns(
      id, tenant_id, purchase_id, client_tx_id, return_number, warehouse_id,
      total_amount, reason, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("return-1", "tenant-1", "purchase-1", "return-tx-1", "RTB-0001",
        "warehouse-1", 10000, "Barang rusak", "user-1", ts);

    expect(() => database.prepare(`INSERT INTO purchase_return_items(
      id, tenant_id, purchase_return_id, purchase_item_id, variant_id, quantity_milli, amount
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run("return-item-1", "tenant-1", "return-1", "purchase-item-1", "variant-1", 1000, 10000))
      .toThrow(/Retur melebihi/);
  });

  it("records supplier payments idempotently and prevents overpayment", () => {
    const { db: database, ts } = setup();
    receive(database, ts, "receipt-1", "receipt-tx-1", 2000);
    database.prepare(`INSERT INTO purchase_payments(
      id, tenant_id, purchase_id, payment_method_id, client_tx_id, amount, paid_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("payment-1", "tenant-1", "purchase-1", "payment-1", "payment-tx-1", 12000, ts, "user-1");
    expect(database.prepare("SELECT paid_amount, payment_status FROM purchases WHERE id = 'purchase-1'").get())
      .toEqual({ paid_amount: 12000, payment_status: "partial" });
    expect(() => database.prepare(`INSERT INTO purchase_payments(
      id, tenant_id, purchase_id, payment_method_id, client_tx_id, amount, paid_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run("payment-2", "tenant-1", "purchase-1", "payment-1", "payment-tx-2", 9000, ts, "user-1"))
      .toThrow(/Pembayaran supplier tidak valid/);
    expect(() => database.prepare("DELETE FROM purchase_payments WHERE id = 'payment-1'").run())
      .toThrow(/append-only/);
  });
});
