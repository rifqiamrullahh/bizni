import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { commitLocalSale, getLocalSaleDetail, listLocalSales, processLocalSaleReturn, type LocalSaleCommitInput } from "./sales";
import { saveLocalSuspendedCart,listLocalSuspendedCarts } from "./suspended-carts";
import { checkoutLocalSale } from "./pos";

describe("atomic local sale workflow", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  async function setup() {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    const ts = "2026-12-17T10:00:00.000Z";

    await database.query("INSERT INTO tenants(id, name, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id;",
      ["tenant-1", "Toko Lokal", ts, ts]);
    await database.query("INSERT INTO profiles(id, username, full_name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;",
      ["user-1", "kasir01", "Kasir", "test-hash", ts, ts]);
    await database.query("INSERT INTO branches(id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;",
      ["branch-1", "tenant-1", "PST", "Pusat", ts, ts]);
    await database.query("INSERT INTO roles(id, tenant_id, code, name, is_owner, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1, ?, ?) RETURNING id;",
      ["role-owner", "tenant-1", "owner", "Pemilik", ts, ts]);
    await database.query("INSERT INTO tenant_users(id, tenant_id, user_id, role_id, status, all_branches, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', 1, ?, ?) RETURNING id;",
      ["membership-1", "tenant-1", "user-1", "role-owner", ts, ts]);
    await database.query("INSERT INTO warehouses(id, tenant_id, branch_id, code, name, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?) RETURNING id;",
      ["warehouse-1", "tenant-1", "branch-1", "UTAMA", "Gudang", ts, ts]);
    await database.query("INSERT INTO products(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING id;",
      ["product-1", "tenant-1", "Beras", ts, ts]);
    await database.query("INSERT INTO product_variants(id, tenant_id, product_id, sku, sell_price, cost_price, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;",
      ["variant-1", "tenant-1", "product-1", "BR-001", 10000, 5000, ts, ts]);
    await database.query("INSERT INTO payment_methods(id, tenant_id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;",
      ["cash-1", "tenant-1", "cash", "Tunai", ts, ts]);
    await database.query("INSERT INTO cash_sessions(id,tenant_id,branch_id,cashier_id,opened_at,opening_cash) VALUES(?,?,?,?,?,?) RETURNING id;",
      ["cash-session-1","tenant-1","branch-1","user-1",ts,100000]);
    await database.query("INSERT INTO customers(id, tenant_id, name, credit_limit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;",
      ["customer-1", "tenant-1", "Pelanggan", 30000, ts, ts]);
    await database.query(`INSERT INTO stock_movements(
      id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
      quantity_milli, unit_cost, reference_type, reference_id, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, 'initial', ?, ?, 'initial', ?, ?, ?) RETURNING id;`,
      ["initial-1", "tenant-1", "branch-1", "warehouse-1", "variant-1", 5000, 5000, "opening-1", "user-1", ts]);
    return { ts };
  }

  function sale(ts: string, overrides: Partial<LocalSaleCommitInput> = {}): LocalSaleCommitInput {
    return {
      tenantId: "tenant-1",
      saleId: "sale-1",
      clientTxId: "tx-1",
      branchId: "branch-1",
      warehouseId: "warehouse-1",
      cashierId: "user-1",
      customerId: null,
      createdAt: ts,
      source: "offline",
      priceTier: "retail",
      subtotal: 20000,
      itemDiscountTotal: 0,
      transactionDiscount: 0,
      taxableAmount: 20000,
      taxRateBp: 0,
      taxInclusive: false,
      taxAmount: 0,
      shippingFee: 0,
      grandTotal: 20000,
      paidAmount: 20000,
      tenderedAmount: 20000,
      changeAmount: 0,
      dueAmount: 0,
      totalCost: 10000,
      items: [{
        id: "sale-item-1",
        variantId: "variant-1",
        productName: "Beras",
        variantName: "",
        sku: "BR-001",
        quantityMilli: 2000,
        unitPrice: 10000,
        priceTier: "retail",
        unitCost: 5000,
        lineSubtotal: 20000,
        discountAmount: 0,
        lineTotal: 20000,
      }],
      payments: [{
        id: "sale-payment-1",
        paymentMethodId: "cash-1",
        type: "cash",
        amount: 20000,
        tendered: 20000,
        createdAt: ts,
      }],
      ...overrides,
    };
  }

  it("commits sale, stock ledger, payment ledger, and invoice number atomically", async () => {
    const { ts } = await setup();
    const result = await commitLocalSale(database!, sale(ts));

    expect(result).toEqual({
      saleId: "sale-1",
      invoiceNumber: "PST-20261217-000001",
      duplicate: false,
    });
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1' AND variant_id = 'variant-1';"))
      .toEqual([{ quantity_milli: 3000 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM sale_payments WHERE sale_id = 'sale-1';"))
      .toEqual([{ count: 1 }]);

    const history = await listLocalSales(database!, {
      userId: "user-1", tenantId: "tenant-1", branchId: "branch-1", search: "PST-20261217",
    });
    expect(history).toMatchObject([{
      id: "sale-1", invoiceNumber: "PST-20261217-000001", customerName: null,
      cashierName: "Kasir", status: "completed", paymentStatus: "paid",
      grandTotal: 20000, paidAmount: 20000, dueAmount: 0, itemCount: 1,
    }]);
    await expect(listLocalSales(database!, {
      userId: "user-1", tenantId: "tenant-1", branchId: "branch-1", search: "tidak-ada",
    })).resolves.toEqual([]);
    const detail = await getLocalSaleDetail(database!, {
      userId: "user-1", tenantId: "tenant-1", branchId: "branch-1", saleId: "sale-1",
    });
    expect(detail).toMatchObject({
      id: "sale-1", subtotal: 20000, grandTotal: 20000,
      items: [{ productName: "Beras", quantityMilli: 2000, lineTotal: 20000 }],
      payments: [{ amount: 20000 }],
    });
    await expect(getLocalSaleDetail(database!, {
      userId: "user-1", tenantId: "tenant-1", branchId: "branch-1", saleId: "missing-sale",
    })).resolves.toBeNull();

    const duplicate = await commitLocalSale(database!, sale(ts, { saleId: "sale-retry", clientTxId: "tx-1" }));
    expect(duplicate).toEqual({ ...result, duplicate: true });
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1' AND variant_id = 'variant-1';"))
      .toEqual([{ quantity_milli: 3000 }]);

    await expect(commitLocalSale(database!, sale(ts, {
      saleId: "sale-conflicting-retry",
      clientTxId: "tx-1",
      shippingFee: 1000,
      grandTotal: 21000,
      paidAmount: 21000,
      tenderedAmount: 21000,
      payments: [{
        id: "payment-conflicting-retry",
        paymentMethodId: "cash-1",
        type: "cash",
        amount: 21000,
        tendered: 21000,
        createdAt: ts,
      }],
    }))).rejects.toThrow("ID transaksi penjualan sudah digunakan untuk data yang berbeda.");
    expect(await database!.query("SELECT COUNT(*) AS count FROM sales WHERE client_tx_id = 'tx-1';"))
      .toEqual([{ count: 1 }]);
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1' AND variant_id = 'variant-1';"))
      .toEqual([{ quantity_milli: 3000 }]);
  });

  it("rolls back invoice numbering, sale rows, stock movements and balances when a late payment write fails", async () => {
    const { ts } = await setup();
    await database!.query(`
      CREATE TEMP TRIGGER fail_sale_payment_insert
      BEFORE INSERT ON main.sale_payments
      BEGIN
        SELECT RAISE(ABORT, 'simulated late payment write failure');
      END;
    `);

    await expect(commitLocalSale(database!, sale(ts))).rejects.toThrow(
      "simulated late payment write failure",
    );

    expect(await database!.query("SELECT COUNT(*) AS count FROM sales;"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM sale_items;"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM sale_payments;"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query(
      "SELECT COUNT(*) AS count FROM stock_movements WHERE movement_type='sale';",
    )).toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM invoice_sequences;"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query(
      "SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-1' AND variant_id='variant-1';",
    )).toEqual([{ quantity_milli: 5000 }]);

    await database!.query("DROP TRIGGER fail_sale_payment_insert;");
    const retry = await commitLocalSale(database!, sale(ts));
    expect(retry).toMatchObject({
      saleId: "sale-1",
      invoiceNumber: "PST-20261217-000001",
      duplicate: false,
    });
    expect(await database!.query(
      "SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-1' AND variant_id='variant-1';",
    )).toEqual([{ quantity_milli: 3000 }]);
  });

  it("records partial sales returns atomically, restocks and prevents duplicate returns", async () => {
    const { ts } = await setup();
    await commitLocalSale(database!, sale(ts));
    const input = {
      id: "return-1", tenantId: "tenant-1", userId: "user-1", saleId: "sale-1",
      refundMethodId: "cash-1", reason: "Barang rusak", restock: true,
      createdAt: "2026-12-18T10:00:00.000Z",
      items: [{ saleItemId: "sale-item-1", quantityMilli: 1000 }],
    };
    const result = await processLocalSaleReturn(database!, input);
    expect(result).toMatchObject({ id: "return-1", refundAmount: 10000, duplicate: false });
    expect(await database!.query("SELECT returned_quantity_milli FROM sale_items WHERE id='sale-item-1';"))
      .toEqual([{ returned_quantity_milli: 1000 }]);
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-1' AND variant_id='variant-1';"))
      .toEqual([{ quantity_milli: 4000 }]);
    expect(await database!.query("SELECT status FROM sales WHERE id='sale-1';"))
      .toEqual([{ status: "partially_returned" }]);
    expect(await database!.query("SELECT type,amount,reason FROM cash_movements WHERE id='sale-return-refund-return-1';"))
      .toEqual([{type:"cash_out",amount:10000,reason:"Pengembalian tunai retur return-1"}]);
    await expect(processLocalSaleReturn(database!, input)).resolves.toMatchObject({ duplicate: true, refundAmount: 10000 });
  });

  it("rejects sales returns beyond the remaining sold quantity", async () => {
    const { ts } = await setup();
    await commitLocalSale(database!, sale(ts));
    await processLocalSaleReturn(database!, {
      id: "return-full", tenantId: "tenant-1", userId: "user-1", saleId: "sale-1",
      refundMethodId: "cash-1", reason: "Retur", restock: false,
      createdAt: "2026-12-18T10:00:00.000Z",
      items: [{ saleItemId: "sale-item-1", quantityMilli: 2000 }],
    });
    await expect(processLocalSaleReturn(database!, {
      id: "return-extra", tenantId: "tenant-1", userId: "user-1", saleId: "sale-1",
      refundMethodId: "cash-1", reason: "Retur tambahan", restock: false,
      createdAt: "2026-12-18T10:01:00.000Z",
      items: [{ saleItemId: "sale-item-1", quantityMilli: 1 }],
    })).rejects.toThrow("melebihi sisa barang");
  });

  it("automatically accrues loyalty points once from a customer's completed sale", async () => {
    const { ts } = await setup();
    await database!.query(
      `INSERT INTO loyalty_rules (
        id, tenant_id, is_active, spend_per_point, point_value, expiry_days, created_at, updated_at
      ) VALUES ('rule-1', 'tenant-1', 1, 10000, 100, 30, ?, ?) RETURNING id;`,
      [ts, ts],
    );
    const input = sale(ts, {
      saleId: "sale-loyalty",
      clientTxId: "tx-loyalty",
      customerId: "customer-1",
    });
    await commitLocalSale(database!, input);
    expect(await database!.query(
      "SELECT type, points, sale_id FROM loyalty_transactions WHERE sale_id = 'sale-loyalty';",
    )).toEqual([{type:"earn",points:2,sale_id:"sale-loyalty"}]);
    expect(await database!.query(
      "SELECT points_balance FROM customers WHERE id = 'customer-1';",
    )).toEqual([{points_balance:2}]);

    await commitLocalSale(database!, sale(ts, {
      saleId: "sale-loyalty-retry",
      clientTxId: "tx-loyalty",
      customerId: "customer-1",
    }));
    expect(await database!.query(
      "SELECT COUNT(*) AS count FROM loyalty_transactions WHERE sale_id = 'sale-loyalty' AND type = 'earn';",
    )).toEqual([{count:1}]);
    expect(await database!.query(
      "SELECT points_balance FROM customers WHERE id = 'customer-1';",
    )).toEqual([{points_balance:2}]);
  });

  it("automatically advances member tier and applies its point multiplier", async () => {
    const { ts } = await setup();
    await database!.query(
      "UPDATE customers SET is_member=1 WHERE id='customer-1';",
    );
    await database!.query(
      `INSERT INTO memberships(id,tenant_id,name,min_total_spent,discount_bp,point_multiplier_bp,sort_order,created_at,updated_at)
       VALUES('tier-silver','tenant-1','Silver',0,0,10000,1,?,?),
             ('tier-gold','tenant-1','Gold',10000,500,20000,2,?,?);`,
      [ts,ts,ts,ts],
    );
    await database!.query(
      `INSERT INTO loyalty_rules(id,tenant_id,is_active,spend_per_point,point_value,min_redeem_points,max_redeem_bp,created_at,updated_at)
       VALUES('rule-tier','tenant-1',1,10000,100,0,5000,?,?);`,
      [ts,ts],
    );
    await commitLocalSale(database!, sale(ts, {
      saleId:"sale-tier-upgrade", clientTxId:"tx-tier-upgrade", customerId:"customer-1",
    }));
    expect(await database!.query("SELECT membership_id,total_spent,points_balance FROM customers WHERE id='customer-1';"))
      .toEqual([{membership_id:"tier-gold",total_spent:20000,points_balance:4}]);
    expect(await database!.query("SELECT points FROM loyalty_transactions WHERE sale_id='sale-tier-upgrade' AND type='earn';"))
      .toEqual([{points:4}]);
  });

  it("redeems customer points atomically with a POS sale and applies the configured discount", async () => {
    const { ts } = await setup();
    await database!.query("UPDATE customers SET points_balance=20 WHERE id='customer-1';");
    await database!.query(
      `INSERT INTO loyalty_rules(id,tenant_id,is_active,spend_per_point,point_value,min_redeem_points,max_redeem_bp,created_at,updated_at)
       VALUES('rule-redeem','tenant-1',1,10000,100,5,5000,?,?);`,[ts,ts],
    );
    const input = sale(ts, {
      saleId:"sale-redeem",clientTxId:"tx-redeem",customerId:"customer-1",
      transactionDiscount:1000,taxableAmount:19000,grandTotal:19000,
      paidAmount:19000,tenderedAmount:19000,loyaltyPointsRedeemed:10,loyaltyDiscount:1000,
      payments:[{id:"payment-redeem",paymentMethodId:"cash-1",type:"cash",amount:19000,tendered:19000,createdAt:ts}],
    });
    await commitLocalSale(database!,input);
    expect(await database!.query("SELECT points_balance FROM customers WHERE id='customer-1';")).toEqual([{points_balance:11}]);
    expect(await database!.query("SELECT type,points,balance_after,sale_id FROM loyalty_transactions WHERE sale_id='sale-redeem' AND type='redeem';"))
      .toEqual([{type:"redeem",points:-10,balance_after:10,sale_id:"sale-redeem"}]);
    expect(await database!.query("SELECT points,value_amount,sale_id FROM loyalty_redemptions WHERE sale_id='sale-redeem';"))
      .toEqual([{points:10,value_amount:1000,sale_id:"sale-redeem"}]);
    await commitLocalSale(database!,{...input,saleId:"sale-redeem-retry"});
    expect(await database!.query("SELECT points_balance FROM customers WHERE id='customer-1';")).toEqual([{points_balance:11}]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM loyalty_redemptions WHERE customer_id='customer-1';")).toEqual([{count:1}]);
  });

  it("rolls back a point redemption when the customer balance is insufficient", async () => {
    const { ts } = await setup();
    await database!.query(
      `INSERT INTO loyalty_rules(id,tenant_id,is_active,spend_per_point,point_value,min_redeem_points,max_redeem_bp,created_at,updated_at)
       VALUES('rule-low','tenant-1',1,10000,100,5,5000,?,?);`,[ts,ts],
    );
    await expect(commitLocalSale(database!,sale(ts,{
      saleId:"sale-low-points",clientTxId:"tx-low-points",customerId:"customer-1",
      transactionDiscount:1000,taxableAmount:19000,grandTotal:19000,paidAmount:19000,tenderedAmount:19000,
      loyaltyPointsRedeemed:10,loyaltyDiscount:1000,
      payments:[{id:"payment-low-points",paymentMethodId:"cash-1",type:"cash",amount:19000,tendered:19000,createdAt:ts}],
    }))).rejects.toThrow("Saldo poin pelanggan tidak mencukupi.");
    expect(await database!.query("SELECT COUNT(*) AS count FROM sales WHERE id='sale-low-points';")).toEqual([{count:0}]);
    expect(await database!.query("SELECT points_balance FROM customers WHERE id='customer-1';")).toEqual([{points_balance:0}]);
  });

  it("creates a receivable for an authorized credit balance", async () => {
    const { ts } = await setup();
    const input = sale(ts, {
      saleId: "sale-credit",
      clientTxId: "tx-credit",
      customerId: "customer-1",
      paidAmount: 5000,
      tenderedAmount: 5000,
      dueAmount: 15000,
      payments: [{
        id: "payment-credit",
        paymentMethodId: "cash-1",
        type: "cash",
        amount: 5000,
        tendered: 5000,
        createdAt: ts,
      }],
    });
    await commitLocalSale(database!, input);
    expect(await database!.query("SELECT original_amount, balance, status FROM receivables WHERE sale_id = 'sale-credit';"))
      .toEqual([{ original_amount: 15000, balance: 15000, status: "open" }]);
  });

  it("requires explicit permissions for discounts and credit sales", async () => {
    const { ts } = await setup();
    await database!.query("UPDATE roles SET is_owner = 0 WHERE id = 'role-owner';");
    await database!.query(
      "INSERT INTO role_permissions (tenant_id, role_id, permission_code) VALUES ('tenant-1', 'role-owner', 'sales.create');",
    );

    await expect(commitLocalSale(database!, sale(ts, {
      saleId: "sale-discount",
      clientTxId: "tx-discount",
      transactionDiscount: 1000,
      taxableAmount: 19000,
      grandTotal: 19000,
      paidAmount: 19000,
      tenderedAmount: 19000,
      payments: [{
        id: "payment-discount",
        paymentMethodId: "cash-1",
        type: "cash",
        amount: 19000,
        tendered: 19000,
        createdAt: ts,
      }],
    }))).rejects.toThrow(/tidak memiliki izin/);

    await expect(commitLocalSale(database!, sale(ts, {
      saleId: "sale-credit-denied",
      clientTxId: "tx-credit-denied",
      customerId: "customer-1",
      paidAmount: 5000,
      tenderedAmount: 5000,
      dueAmount: 15000,
      payments: [{
        id: "payment-credit-denied",
        paymentMethodId: "cash-1",
        type: "cash",
        amount: 5000,
        tendered: 5000,
        createdAt: ts,
      }],
    }))).rejects.toThrow(/tidak memiliki izin/);

    expect(await database!.query("SELECT COUNT(*) AS count FROM sales;"))
      .toEqual([{ count: 0 }]);
  });

  it("rejects committing a sale against another branch's warehouse", async () => {
    const { ts } = await setup();
    await database!.query(
      "INSERT INTO branches(id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;",
      ["branch-2", "tenant-1", "CB2", "Cabang Dua", ts, ts],
    );
    await database!.query(
      "INSERT INTO warehouses(id, tenant_id, branch_id, code, name, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?) RETURNING id;",
      ["warehouse-2", "tenant-1", "branch-2", "UTAMA2", "Gudang Cabang Dua", ts, ts],
    );

    await expect(commitLocalSale(database!, sale(ts, {
      warehouseId: "warehouse-2",
    }))).rejects.toThrow("Gudang transaksi tidak aktif atau bukan milik cabang ini.");

    expect(await database!.query("SELECT COUNT(*) AS count FROM sales;")).toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM invoice_sequences;")).toEqual([{ count: 0 }]);
  });

  it("rejects insufficient stock with product, SKU, available and requested quantities without writing a sale", async () => {
    const { ts } = await setup();
    await expect(commitLocalSale(database!, sale(ts, {
      items: [{
        id: "sale-item-1", variantId: "variant-1", productName: "Beras",
        variantName: "", sku: "BR-001", quantityMilli: 6000, unitPrice: 10000,
        priceTier: "retail", unitCost: 5000, lineSubtotal: 60000,
        discountAmount: 0, lineTotal: 60000,
      }],
      subtotal: 60000, taxableAmount: 60000, grandTotal: 60000,
      paidAmount: 60000, tenderedAmount: 60000, dueAmount: 0,
      payments: [{
        id: "payment-overstock", paymentMethodId: "cash-1", type: "cash",
        amount: 60000, tendered: 60000, createdAt: ts,
      }],
      totalCost: 30000,
    }))).rejects.toThrow("Stok tidak mencukupi untuk Beras (SKU BR-001). Tersedia 5, diminta 6.");

    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1' AND variant_id = 'variant-1';"))
      .toEqual([{ quantity_milli: 5000 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM stock_movements WHERE reference_id = 'sale-1' AND movement_type = 'sale';"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM sales;"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM invoice_sequences;"))
      .toEqual([{ count: 0 }]);
  });
  it("rolls back the entire checkout and invoice sequence when a late payment write fails", async () => {
    const { ts } = await setup();
    await database!.query(`
      CREATE TRIGGER fail_sale_payment_for_recovery_test
      BEFORE INSERT ON sale_payments
      BEGIN
        SELECT RAISE(ABORT, 'simulated late payment write failure');
      END;
    `);

    await expect(commitLocalSale(database!, sale(ts)))
      .rejects.toThrow("simulated late payment write failure");

    expect(await database!.query("SELECT COUNT(*) AS count FROM sales;"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM sale_items;"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM sale_payments;"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM stock_movements WHERE movement_type='sale';"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-1' AND variant_id='variant-1';"))
      .toEqual([{ quantity_milli: 5000 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM invoice_sequences;"))
      .toEqual([{ count: 0 }]);

    await database!.query("DROP TRIGGER fail_sale_payment_for_recovery_test;");
    const retry = await commitLocalSale(database!, sale(ts));
    expect(retry).toEqual({
      saleId: "sale-1",
      invoiceNumber: "PST-20261217-000001",
      duplicate: false,
    });
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-1' AND variant_id='variant-1';"))
      .toEqual([{ quantity_milli: 3000 }]);
  });

  it("rejects direct stock balance edits that disagree with the immutable movement ledger", async () => {
    const { ts } = await setup();

    await expect(database!.query(
      "UPDATE stock_balances SET quantity_milli = 9999 WHERE tenant_id = 'tenant-1' AND warehouse_id = 'warehouse-1' AND variant_id = 'variant-1' RETURNING quantity_milli;",
    )).rejects.toThrow(/Saldo stok harus sesuai dengan buku mutasi stok/);

    await expect(database!.query(
      "DELETE FROM stock_balances WHERE tenant_id = 'tenant-1' AND warehouse_id = 'warehouse-1' AND variant_id = 'variant-1' RETURNING variant_id;",
    )).rejects.toThrow(/Saldo stok harus sesuai dengan buku mutasi stok/);

    expect(await database!.query(
      "SELECT quantity_milli FROM stock_balances WHERE tenant_id = 'tenant-1' AND warehouse_id = 'warehouse-1' AND variant_id = 'variant-1';",
    )).toEqual([{ quantity_milli: 5000 }]);

    await commitLocalSale(database!, sale(ts));
    expect(await database!.query(
      "SELECT b.quantity_milli AS projected, COALESCE(SUM(m.quantity_milli), 0) AS ledger FROM stock_balances b JOIN stock_movements m ON m.tenant_id = b.tenant_id AND m.warehouse_id = b.warehouse_id AND m.variant_id = b.variant_id WHERE b.tenant_id = 'tenant-1' AND b.warehouse_id = 'warehouse-1' AND b.variant_id = 'variant-1' GROUP BY b.tenant_id, b.warehouse_id, b.variant_id;",
    )).toEqual([{ projected: 3000, ledger: 3000 }]);
  });

  it("prevents concurrent checkouts from overselling and keeps the stock ledger balanced", async () => {
    const { ts } = await setup();
    const makeConcurrentSale = (suffix: string): LocalSaleCommitInput => sale(ts, {
      saleId: `sale-${suffix}`,
      clientTxId: `tx-${suffix}`,
      items: [{
        id: `sale-item-${suffix}`,
        variantId: "variant-1",
        productName: "Beras",
        variantName: "",
        sku: "BR-001",
        quantityMilli: 3000,
        unitPrice: 10000,
        priceTier: "retail",
        unitCost: 5000,
        lineSubtotal: 30000,
        discountAmount: 0,
        lineTotal: 30000,
      }],
      subtotal: 30000,
      taxableAmount: 30000,
      grandTotal: 30000,
      paidAmount: 30000,
      tenderedAmount: 30000,
      totalCost: 15000,
      payments: [{
        id: `payment-${suffix}`,
        paymentMethodId: "cash-1",
        type: "cash",
        amount: 30000,
        tendered: 30000,
        createdAt: ts,
      }],
    });

    const results = await Promise.allSettled([
      commitLocalSale(database!, makeConcurrentSale("concurrent-a")),
      commitLocalSale(database!, makeConcurrentSale("concurrent-b")),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);

    const balances = await database!.query<{ quantity_milli: number }>(
      "SELECT quantity_milli FROM stock_balances WHERE tenant_id='tenant-1' AND warehouse_id='warehouse-1' AND variant_id='variant-1';",
    );
    const ledger = await database!.query<{ balance: number; movement_count: number }>(
      `SELECT COALESCE(SUM(quantity_milli), 0) AS balance, COUNT(*) AS movement_count
       FROM stock_movements
       WHERE tenant_id='tenant-1' AND warehouse_id='warehouse-1' AND variant_id='variant-1';`,
    );
    const sales = await database!.query<{ count: number }>(
      "SELECT COUNT(*) AS count FROM sales WHERE tenant_id='tenant-1';",
    );
    const saleMovements = await database!.query<{ count: number }>(
      "SELECT COUNT(*) AS count FROM stock_movements WHERE tenant_id='tenant-1' AND movement_type='sale';",
    );

    expect(balances).toEqual([{ quantity_milli: 2000 }]);
    expect(ledger).toEqual([{ balance: 2000, movement_count: 2 }]);
    expect(sales).toEqual([{ count: 1 }]);
    expect(saleMovements).toEqual([{ count: 1 }]);
  });

  it("consumes a held order atomically, retaining it on failure and blocking a second checkout",async()=>{
    await setup();
    const db=database!,scope={userId:"user-1",tenantId:"tenant-1",branchId:"branch-1"};
    const lines=[{variantId:"variant-1",quantityMilli:1000}];
    const cart=await saveLocalSuspendedCart(db,{...scope,lines,label:"Tamu"});
    await db.query("INSERT INTO lan_orders(tenant_id,branch_id,order_id,cart_id,request_json,label) VALUES(?,?,?,?,?,?)",
      [scope.tenantId,scope.branchId,"demo",cart.id,"{}","Tamu"]);
    const input={...scope,lines,paymentMethodId:"cash-1",cashSessionId:"cash-session-1",tendered:10000,
      sourceCartId:cart.id,clientTxId:"lan-sale"};
    await db.exec("CREATE TRIGGER fail_link BEFORE UPDATE ON lan_orders BEGIN SELECT RAISE(ABORT,'link failed'); END;");
    await expect(checkoutLocalSale(db,input)).rejects.toThrow("link failed");
    expect(await listLocalSuspendedCarts(db,scope)).toHaveLength(1);
    expect(await db.query("SELECT id FROM sales")).toHaveLength(0);
    await db.exec("DROP TRIGGER fail_link;");
    const sale=await checkoutLocalSale(db,input);
    expect(await db.query("SELECT sale_id FROM lan_orders")).toEqual([{sale_id:sale.saleId}]);
    expect(await listLocalSuspendedCarts(db,scope)).toHaveLength(0);
    expect(await checkoutLocalSale(db,input)).toMatchObject({saleId:sale.saleId,duplicate:true});
    await expect(checkoutLocalSale(db,{...input,clientTxId:"second"})).rejects.toThrow("sudah diproses");
    expect(await db.query("SELECT id FROM sales")).toHaveLength(1);
    expect(await db.query("SELECT quantity_milli FROM stock_balances")).toEqual([{quantity_milli:4000}]);
  });

  it("replays an interrupted POS checkout before checking changed stock or cash-session state", async () => {
    const { ts } = await setup();
    const input = {
      userId:"user-1",tenantId:"tenant-1",branchId:"branch-1",
      lines:[{variantId:"variant-1",quantityMilli:1000}],
      paymentMethodId:"cash-1",cashSessionId:"cash-session-1",tendered:10000,
      clientTxId:"pos-retry-1",
    };
    const first = await checkoutLocalSale(database!,input);
    expect(first.duplicate).toBe(false);
    await database!.query("UPDATE cash_sessions SET closed_at=? WHERE id='cash-session-1';",[ts]);
    await database!.query(`INSERT INTO stock_movements (
      id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,
      reference_type,reference_id,created_by,created_at
    ) VALUES ('recovery-adjustment-1','tenant-1','branch-1','warehouse-1','variant-1',
      'adjustment_out',-4000,'test','recovery-adjustment-1','user-1',?);`,[ts]);
    const replay = await checkoutLocalSale(database!,input);
    expect(replay).toEqual({...first,duplicate:true});
    expect(await database!.query("SELECT COUNT(*) AS count FROM sales WHERE client_tx_id='pos-retry-1';"))
      .toEqual([{count:1}]);
  });

});
