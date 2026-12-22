import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import {
  createLocalPurchaseOrder,
  payLocalSupplier,
  receiveLocalPurchase,
  returnLocalPurchase,
  listLocalSuppliers,
  saveLocalSupplier,
  archiveLocalSupplier,
  listLocalPurchases,
  getLocalPurchase,
  type PurchaseOrderInput,
  type PurchaseReceiptInput,
} from "./purchasing";

describe("atomic local purchasing workflows", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  async function setup() {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    const ts = "2026-12-17T10:00:00.000Z";
    await database.query("INSERT INTO tenants(id, name, created_at, updated_at) VALUES (?, ?, ?, ?) RETURNING id;", ["tenant-1", "Toko", ts, ts]);
    await database.query("INSERT INTO profiles(id, username, full_name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;", ["user-1", "admin", "Admin", "hash", ts, ts]);
    await database.query("INSERT INTO branches(id, tenant_id, code, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;", ["branch-1", "tenant-1", "PST", "Pusat", ts, ts]);
    await database.query("INSERT INTO roles(id, tenant_id, code, name, is_owner, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 1, ?, ?) RETURNING id;", ["role-owner", "tenant-1", "owner", "Pemilik", ts, ts]);
    await database.query("INSERT INTO tenant_users(id, tenant_id, user_id, role_id, status, all_branches, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', 1, ?, ?) RETURNING id;", ["membership-1", "tenant-1", "user-1", "role-owner", ts, ts]);
    await database.query("INSERT INTO warehouses(id, tenant_id, branch_id, code, name, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?) RETURNING id;", ["warehouse-1", "tenant-1", "branch-1", "UTAMA", "Gudang", ts, ts]);
    await database.query("INSERT INTO products(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING id;", ["product-1", "tenant-1", "Beras", ts, ts]);
    await database.query("INSERT INTO product_variants(id, tenant_id, product_id, sku, sell_price, cost_price, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;", ["variant-1", "tenant-1", "product-1", "BR-001", 15000, 10000, ts, ts]);
    await database.query("INSERT INTO suppliers(id, tenant_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?) RETURNING id;", ["supplier-1", "tenant-1", "Supplier Beras", ts, ts]);
    await database.query("INSERT INTO payment_methods(id, tenant_id, type, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id;", ["transfer-1", "tenant-1", "transfer", "Transfer", ts, ts]);
    return { ts };
  }

  function order(ts: string, overrides: Partial<PurchaseOrderInput> = {}): PurchaseOrderInput {
    return {
      id: "purchase-1",
      tenantId: "tenant-1",
      supplierId: "supplier-1",
      branchId: "branch-1",
      warehouseId: "warehouse-1",
      clientTxId: "po-tx-1",
      poNumber: "PO-0001",
      orderDate: ts.slice(0, 10),
      createdAt: ts,
      createdBy: "user-1",
      subtotal: 20000,
      discountAmount: 0,
      additionalCost: 0,
      taxAmount: 0,
      grandTotal: 20000,
      items: [{
        id: "purchase-item-1",
        variantId: "variant-1",
        quantityMilli: 2000,
        unitCost: 10000,
        discountAmount: 0,
        lineTotal: 20000,
      }],
      ...overrides,
    };
  }

  function receipt(ts: string, id: string, txId: string, qty: number): PurchaseReceiptInput {
    return {
      id,
      tenantId: "tenant-1",
      purchaseId: "purchase-1",
      clientTxId: txId,
      receivedAt: ts,
      receivedBy: "user-1",
      items: [{
        id: `receipt-item-${id}`,
        purchaseItemId: "purchase-item-1",
        quantityMilli: qty,
        unitCost: 10000,
      }],
    };
  }

  it("receives 100 units atomically when a supplier purchase is already delivered, without duplicate stock on retry", async () => {
    const {ts}=await setup();
    const input=order(ts,{receiveImmediately:true,subtotal:1000000,grandTotal:1000000,
      items:[{id:"purchase-item-1",variantId:"variant-1",quantityMilli:100000,unitCost:10000,discountAmount:0,lineTotal:1000000}]});
    expect(await createLocalPurchaseOrder(database!,input)).toEqual({id:"purchase-1",duplicate:false});
    expect(await createLocalPurchaseOrder(database!,{...input,id:"purchase-retry"})).toEqual({id:"purchase-1",duplicate:true});
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-1';")).toEqual([{quantity_milli:100000}]);
    expect(await listLocalPurchases(database!,{userId:"user-1",tenantId:"tenant-1",branchId:"branch-1"})).toEqual([
      expect.objectContaining({itemCount:1,orderedQuantityMilli:100000,receivedQuantityMilli:100000,status:"received",grandTotal:1000000})
    ]);
    const detail=await getLocalPurchase(database!,{userId:"user-1",tenantId:"tenant-1",branchId:"branch-1",purchaseId:"purchase-1"});
    expect(detail?.items[0]).toMatchObject({quantityMilli:100000,receivedQuantityMilli:100000});
  });

  it("rolls back an immediate purchase if its receipt cannot be committed",async()=>{
    const {ts}=await setup();
    await createLocalPurchaseOrder(database!,order(ts));
    await receiveLocalPurchase(database!,receipt(ts,"existing-receipt","collision-key",1000));
    const input=order(ts,{id:"purchase-2",poNumber:"PO-0002",clientTxId:"collision-key",receiveImmediately:true,
      items:[{id:"purchase-item-2",variantId:"variant-1",quantityMilli:2000,unitCost:10000,discountAmount:0,lineTotal:20000}]});
    await expect(createLocalPurchaseOrder(database!,input)).rejects.toThrow(/sudah digunakan/);
    expect(await database!.query("SELECT id FROM purchases WHERE id='purchase-2'")).toEqual([]);
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-1'")).toEqual([{quantity_milli:1000}]);
  });

  it("creates a purchase, receives stock in stages, pays supplier, and returns goods", async () => {
    const { ts } = await setup();
    expect(await createLocalPurchaseOrder(database!, order(ts)))
      .toEqual({ id: "purchase-1", duplicate: false });
    expect(await createLocalPurchaseOrder(database!, order(ts, { id: "po-retry" })))
      .toEqual({ id: "purchase-1", duplicate: true });

    await receiveLocalPurchase(database!, receipt(ts, "receipt-1", "receipt-tx-1", 1000));
    expect(await database!.query("SELECT status FROM purchases WHERE id = 'purchase-1';"))
      .toEqual([{ status: "partially_received" }]);
    await receiveLocalPurchase(database!, receipt(ts, "receipt-2", "receipt-tx-2", 1000));
    expect(await database!.query("SELECT status FROM purchases WHERE id = 'purchase-1';"))
      .toEqual([{ status: "received" }]);
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1';"))
      .toEqual([{ quantity_milli: 2000 }]);

    await payLocalSupplier(database!, {
      id: "payment-1", tenantId: "tenant-1", purchaseId: "purchase-1",
      paymentMethodId: "transfer-1", clientTxId: "payment-tx-1",
      amount: 10000, paidAt: ts, createdBy: "user-1",
    });
    await returnLocalPurchase(database!, {
      id: "return-1", tenantId: "tenant-1", purchaseId: "purchase-1",
      clientTxId: "return-tx-1", returnNumber: "RTB-0001",
      warehouseId: "warehouse-1", totalAmount: 5000,
      reason: "Kemasan rusak", createdBy: "user-1", createdAt: ts,
      items: [{
        id: "return-item-1", purchaseItemId: "purchase-item-1",
        variantId: "variant-1", quantityMilli: 500, amount: 5000,
      }],
    });
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1';"))
      .toEqual([{ quantity_milli: 1500 }]);
    expect(await database!.query("SELECT returned_amount, payment_status FROM purchases WHERE id = 'purchase-1';"))
      .toEqual([{ returned_amount: 5000, payment_status: "partial" }]);
    const returnedDetail = await getLocalPurchase(database!, {
      userId: "user-1", tenantId: "tenant-1", branchId: "branch-1", purchaseId: "purchase-1",
    });
    expect(returnedDetail?.items[0]?.returnedQuantityMilli).toBe(500);

    await payLocalSupplier(database!, {
      id: "payment-2", tenantId: "tenant-1", purchaseId: "purchase-1",
      paymentMethodId: "transfer-1", clientTxId: "payment-tx-2",
      amount: 5000, paidAt: ts, createdBy: "user-1",
    });
    expect(await database!.query("SELECT paid_amount, returned_amount, payment_status FROM purchases WHERE id = 'purchase-1';"))
      .toEqual([{ paid_amount: 15000, returned_amount: 5000, payment_status: "paid" }]);
  });


  it("records a supplier cash payment and drawer movement atomically, with safe retries",async()=>{
    const {ts}=await setup();const db=database!;
    await createLocalPurchaseOrder(db,order(ts));
    await db.query("INSERT INTO payment_methods(id,tenant_id,type,name,created_at,updated_at) VALUES('cash','tenant-1','cash','Tunai',?,?)",[ts,ts]);
    await db.query("INSERT INTO cash_sessions(id,tenant_id,branch_id,cashier_id,opened_at,opening_cash) VALUES('shift','tenant-1','branch-1','user-1',?,20000)",[ts]);
    const input={id:"pay",tenantId:"tenant-1",branchId:"branch-1",purchaseId:"purchase-1",cashSessionId:"shift",
      paymentMethodId:"cash",clientTxId:"cash-tx",amount:5000,paidAt:ts,createdBy:"user-1"};
    expect(await payLocalSupplier(db,input)).toEqual({id:"pay",duplicate:false});
    expect(await payLocalSupplier(db,{...input,id:"retry"})).toEqual({id:"pay",duplicate:true});
    await expect(payLocalSupplier(db,{...input,amount:6000})).rejects.toThrow(/data yang berbeda/);
    await expect(payLocalSupplier(db,{...input,cashSessionId:null})).rejects.toThrow(/data yang berbeda/);
    await expect(payLocalSupplier(db,{...input,id:"over",clientTxId:"over",amount:20000})).rejects.toThrow();
    await expect(payLocalSupplier(db,{...input,id:"wrong",clientTxId:"wrong",paymentMethodId:"transfer-1"})).rejects.toThrow(/tunai/);
    expect(await db.query("SELECT paid_amount FROM purchases WHERE id='purchase-1'")).toEqual([{paid_amount:5000}]);
    expect(await db.query("SELECT id,type,amount FROM cash_movements")).toEqual([{id:"supplier-cash-pay",type:"cash_out",amount:5000}]);
  });

  it("checks branch scope before returning idempotent receipt, payment, and return retries", async () => {
    const { ts } = await setup();
    await createLocalPurchaseOrder(database!, order(ts));
    const receiptInput = receipt(ts, "receipt-1", "receipt-tx-1", 1000);
    await receiveLocalPurchase(database!, receiptInput);
    const paymentInput = {
      id: "payment-1", tenantId: "tenant-1", purchaseId: "purchase-1",
      paymentMethodId: "transfer-1", clientTxId: "payment-tx-1",
      amount: 5000, paidAt: ts, createdBy: "user-1",
    };
    await payLocalSupplier(database!, paymentInput);
    const returnInput = {
      id: "return-1", tenantId: "tenant-1", purchaseId: "purchase-1",
      clientTxId: "return-tx-1", returnNumber: "RTB-0001",
      warehouseId: "warehouse-1", totalAmount: 5000,
      reason: "Kemasan rusak", createdBy: "user-1", createdAt: ts,
      items: [{
        id: "return-item-1", purchaseItemId: "purchase-item-1",
        variantId: "variant-1", quantityMilli: 500, amount: 5000,
      }],
    };
    await returnLocalPurchase(database!, returnInput);

    await database!.query(
      "UPDATE tenant_users SET all_branches = 0 WHERE id = 'membership-1';",
    );
    await database!.query(
      "DELETE FROM tenant_user_branches WHERE tenant_id = 'tenant-1' AND tenant_user_id = 'membership-1';",
    );

    await expect(receiveLocalPurchase(database!, receiptInput))
      .rejects.toThrow(/acceso|akses ke cabang/i);
    await expect(payLocalSupplier(database!, paymentInput))
      .rejects.toThrow(/akses ke cabang/i);
    await expect(returnLocalPurchase(database!, returnInput))
      .rejects.toThrow(/akses ke cabang/i);
  });

  it("uses shared half-up Rupiah arithmetic for fractional purchase quantities", async () => {
    const { ts } = await setup();
    const input = order(ts, {
      subtotal: 15002,
      grandTotal: 15002,
      items: [{
        id: "purchase-item-rounding",
        variantId: "variant-1",
        quantityMilli: 1500,
        unitCost: 10001,
        discountAmount: 0,
        lineTotal: 15002,
      }],
    });
    expect(await createLocalPurchaseOrder(database!, input))
      .toEqual({ id: "purchase-1", duplicate: false });
    expect(await database!.query(
      "SELECT subtotal, grand_total FROM purchases WHERE id = 'purchase-1';",
    )).toEqual([{ subtotal: 15002, grand_total: 15002 }]);
  });

  it("rolls back an over-receipt without retaining the receipt header", async () => {
    const { ts } = await setup();
    await createLocalPurchaseOrder(database!, order(ts));
    await expect(receiveLocalPurchase(database!, receipt(ts, "receipt-over", "receipt-tx-over", 3000)))
      .rejects.toThrow(/Penerimaan melebihi/);
    expect(await database!.query("SELECT COUNT(*) AS count FROM purchase_receipts;"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM stock_movements;"))
      .toEqual([{ count: 0 }]);
  });
  it("rejects fractional Rupiah amounts in purchase orders before writing", async () => {
    const { ts } = await setup();
    await expect(createLocalPurchaseOrder(database!, order(ts, {
      subtotal: 20000.5,
    }))).rejects.toThrow(/subtotal harus berupa bilangan Rupiah bulat/);
    expect(await database!.query("SELECT COUNT(*) AS count FROM purchases;"))
      .toEqual([{ count: 0 }]);
  });

  it("manages suppliers and lists purchase details within the authorized branch", async () => {
    const { ts } = await setup();
    const saved = await saveLocalSupplier(database!, {
      id: "supplier-2", tenantId: "tenant-1", userId: "user-1",
      name: "Supplier Gula", contactName: "Budi", phone: "08123456789",
      email: "budi@example.com", address: "Purwokerto", paymentTermDays: 14,
      note: "Kirim pagi", updatedAt: ts,
    });
    expect(saved).toEqual({ id: "supplier-2", created: true });
    expect(await listLocalSuppliers(database!, { userId: "user-1", tenantId: "tenant-1" }))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "supplier-2", name: "Supplier Gula", paymentTermDays: 14 }),
      ]));
    await saveLocalSupplier(database!, {
      id: "supplier-2", tenantId: "tenant-1", userId: "user-1",
      name: "Supplier Gula Jaya", paymentTermDays: 30, updatedAt: ts,
    });
    expect((await listLocalSuppliers(database!, { userId: "user-1", tenantId: "tenant-1" }))
      .find(row => row.id === "supplier-2")?.name).toBe("Supplier Gula Jaya");

    await createLocalPurchaseOrder(database!, order(ts));
    const purchases = await listLocalPurchases(database!, {
      userId: "user-1", tenantId: "tenant-1", branchId: "branch-1",
    });
    expect(purchases).toEqual([
      expect.objectContaining({ id: "purchase-1", poNumber: "PO-0001", supplierName: "Supplier Beras", itemCount: 1 }),
    ]);
    const detail = await getLocalPurchase(database!, {
      userId: "user-1", tenantId: "tenant-1", branchId: "branch-1", purchaseId: "purchase-1",
    });
    expect(detail?.items).toEqual([
      expect.objectContaining({ id: "purchase-item-1", quantityMilli: 2000, receivedQuantityMilli: 0 }),
    ]);

    await archiveLocalSupplier(database!, {
      userId: "user-1", tenantId: "tenant-1", supplierId: "supplier-2", archivedAt: ts,
    });
    expect((await listLocalSuppliers(database!, { userId: "user-1", tenantId: "tenant-1" }))
      .some(row => row.id === "supplier-2")).toBe(false);
  });

  it("rejects invalid supplier payment terms and malformed email", async () => {
    const { ts } = await setup();
    await expect(saveLocalSupplier(database!, {
      id: "supplier-bad", tenantId: "tenant-1", userId: "user-1",
      name: "Supplier", paymentTermDays: 500, updatedAt: ts,
    })).rejects.toThrow(/Tempo pembayaran/);
    await expect(saveLocalSupplier(database!, {
      id: "supplier-bad", tenantId: "tenant-1", userId: "user-1",
      name: "Supplier", email: "not-an-email", paymentTermDays: 0, updatedAt: ts,
    })).rejects.toThrow(/Format email/);
    expect(await database!.query("SELECT COUNT(*) AS count FROM suppliers WHERE id = 'supplier-bad';"))
      .toEqual([{ count: 0 }]);
  });
  it("rejects supplier returns that would make paid plus returned exceed purchase total", async () => {
    const { ts } = await setup();
    await createLocalPurchaseOrder(database!, order(ts));
    await receiveLocalPurchase(database!, receipt(ts, "receipt-full", "receipt-tx-full", 2000));
    await payLocalSupplier(database!, {
      id: "payment-large", tenantId: "tenant-1", purchaseId: "purchase-1",
      paymentMethodId: "transfer-1", clientTxId: "payment-tx-large",
      amount: 15000, paidAt: ts, createdBy: "user-1",
    });
    await expect(returnLocalPurchase(database!, {
      id: "return-over-value", tenantId: "tenant-1", purchaseId: "purchase-1",
      clientTxId: "return-tx-over-value", returnNumber: "RTB-OVER",
      warehouseId: "warehouse-1", totalAmount: 6000,
      reason: "Barang rusak", createdBy: "user-1", createdAt: ts,
      items: [{
        id: "return-item-over-value", purchaseItemId: "purchase-item-1",
        variantId: "variant-1", quantityMilli: 600, amount: 6000,
      }],
    })).rejects.toThrow(/Nilai retur melebihi sisa nilai pembelian/);
    expect(await database!.query("SELECT returned_amount FROM purchases WHERE id = 'purchase-1';"))
      .toEqual([{ returned_amount: 0 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM purchase_returns;"))
      .toEqual([{ count: 0 }]);
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id = 'warehouse-1';"))
      .toEqual([{ quantity_milli: 2000 }]);
  });

});
