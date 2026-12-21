import { getLocalReportData } from "./reports";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import {
  collectLocalReceivable,
  redeemLocalLoyalty,
  recordLocalLoyaltyTransaction,
  returnLocalSale,
  voidLocalSale,
} from "./settlements";

describe("atomic local settlement workflows", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  async function setup(credit = true) {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    const ts = "2026-12-17T10:00:00.000Z";
    const exec = (sql: string, args: unknown[]) => database!.query(sql, args as never[]);
    await exec("INSERT INTO tenants(id,name,created_at,updated_at) VALUES(?,?,?,?) RETURNING id;", ["t1","Toko",ts,ts]);
    await exec("INSERT INTO profiles(id,username,full_name,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?) RETURNING id;", ["u1","admin","Admin","hash",ts,ts]);
    await exec("INSERT INTO branches(id,tenant_id,code,name,created_at,updated_at) VALUES(?,?,?,?,?,?) RETURNING id;", ["b1","t1","PST","Pusat",ts,ts]);
    await exec("INSERT INTO roles(id,tenant_id,code,name,is_owner,is_system,created_at,updated_at) VALUES(?,?,?,?,1,1,?,?) RETURNING id;", ["r1","t1","owner","Pemilik",ts,ts]);
    await exec("INSERT INTO tenant_users(id,tenant_id,user_id,role_id,status,all_branches,created_at,updated_at) VALUES(?,?,?,?, 'active',1,?,?) RETURNING id;", ["tu1","t1","u1","r1",ts,ts]);
    await exec("INSERT INTO warehouses(id,tenant_id,branch_id,code,name,is_default,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?) RETURNING id;", ["w1","t1","b1","UTAMA","Gudang",ts,ts]);
    await exec("INSERT INTO products(id,tenant_id,name,created_at,updated_at) VALUES(?,?,?,?,?) RETURNING id;", ["p1","t1","Beras",ts,ts]);
    await exec("INSERT INTO product_variants(id,tenant_id,product_id,sku,sell_price,cost_price,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?) RETURNING id;", ["v1","t1","p1","BR-1",10000,5000,ts,ts]);
    await exec("INSERT INTO customers(id,tenant_id,name,created_at,updated_at) VALUES(?,?,?,?,?) RETURNING id;", ["c1","t1","Pelanggan",ts,ts]);
    await exec("INSERT INTO payment_methods(id,tenant_id,type,name,created_at,updated_at) VALUES(?,?,?,?,?,?) RETURNING id;", ["pm1","t1","cash","Tunai",ts,ts]);
    await exec("INSERT INTO payment_methods(id,tenant_id,type,name,created_at,updated_at) VALUES(?,?,?,?,?,?) RETURNING id;", ["pm2","t1","transfer","Transfer",ts,ts]);
    await exec(`INSERT INTO sales(
      id,tenant_id,client_tx_id,invoice_number,branch_id,warehouse_id,cashier_id,customer_id,
      status,payment_status,subtotal,taxable_amount,grand_total,paid_amount,due_amount,due_date,total_cost,created_at
    ) VALUES('s1','t1','tx1','PST-001','b1','w1','u1','c1','completed',${credit ? "'partial',20000,20000,20000,10000,10000" : "'paid',20000,20000,20000,20000,0"},'2026-12-31',10000,?) RETURNING id;`, [ts]);
    await exec(`INSERT INTO sale_items(id,tenant_id,sale_id,variant_id,product_name,variant_name,sku,quantity_milli,unit_price,unit_cost,line_subtotal,line_total)
      VALUES('si1','t1','s1','v1','Beras','','BR-1',2000,10000,5000,20000,20000) RETURNING id;`, []);
    await exec(`INSERT INTO stock_movements(id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,unit_cost,reference_type,reference_id,created_by,created_at)
      VALUES('sm1','t1','b1','w1','v1','initial',5000,5000,'initial','opening','u1',?) RETURNING id;`, [ts]);
    if (credit) await exec("INSERT INTO receivables(id,tenant_id,customer_id,sale_id,branch_id,original_amount,due_date,created_at,updated_at) VALUES('ar1','t1','c1','s1','b1',10000,'2026-12-31',?,?) RETURNING id;", [ts,ts]);
    return { ts, exec };
  }

  it("returns goods atomically and restores stock only when requested", async () => {
    const { ts } = await setup();
    const result = await returnLocalSale(database!, {
      id:"ret1", tenantId:"t1", saleId:"s1", returnNumber:"RET-001",
      branchId:"b1", warehouseId:"w1", refundAmount:5000,
      reason:"Barang rusak", restock:true, createdBy:"u1", createdAt:ts,
      items:[{id:"ri1",saleItemId:"si1",variantId:"v1",quantityMilli:500,refundAmount:5000}],
    });
    expect(result).toEqual({id:"ret1",duplicate:false});
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='w1' AND variant_id='v1';"))
      .toEqual([{quantity_milli:5500}]);
    expect(await database!.query("SELECT status FROM sales WHERE id='s1';"))
      .toEqual([{status:"partially_returned"}]);
    expect(await returnLocalSale(database!, {
      id:"retry",tenantId:"t1",saleId:"s1",returnNumber:"RET-001",branchId:"b1",warehouseId:"w1",
      refundAmount:5000,reason:"Barang rusak",restock:true,createdBy:"u1",createdAt:ts,
      items:[{id:"ri-retry",saleItemId:"si1",variantId:"v1",quantityMilli:500,refundAmount:5000}],
    })).toEqual({id:"ret1",duplicate:true});
    await expect(returnLocalSale(database!, {
      id:"ret-conflict",tenantId:"t1",saleId:"s1",returnNumber:"RET-001",
      branchId:"b1",warehouseId:"w1",refundAmount:4000,
      reason:"Barang rusak",restock:true,createdBy:"u1",createdAt:ts,
      items:[{id:"ri-conflict",saleItemId:"si1",variantId:"v1",quantityMilli:400,refundAmount:4000}],
    })).rejects.toThrow(/Nomor retur sudah digunakan/);
  });

  it("reverses loyalty points proportionally across multiple partial returns", async () => {
    const { ts } = await setup();
    await database!.query(
      `INSERT INTO loyalty_transactions (
        id, tenant_id, customer_id, type, points, balance_after,
        sale_id, created_by, created_at
      ) VALUES ('earn-return-s1', 't1', 'c1', 'earn', 5, 5, 's1', 'u1', ?) RETURNING id;`,
      [ts],
    );

    const first = {
      id:"ret-loyalty-1",tenantId:"t1",saleId:"s1",returnNumber:"RET-LOYALTY-1",
      branchId:"b1",warehouseId:"w1",refundAmount:5000,
      reason:"Retur sebagian",restock:true,createdBy:"u1",createdAt:ts,
      items:[{id:"ri-loyalty-1",saleItemId:"si1",variantId:"v1",quantityMilli:500,refundAmount:5000}],
    };
    expect(await returnLocalSale(database!, first)).toEqual({id:"ret-loyalty-1",duplicate:false});
    expect(await database!.query(
      "SELECT type, points, sale_return_id FROM loyalty_transactions WHERE sale_id='s1' ORDER BY created_at, id;",
    )).toEqual([
      {type:"earn",points:5,sale_return_id:null},
      {type:"reverse",points:-1,sale_return_id:"ret-loyalty-1"},
    ]);
    expect(await database!.query("SELECT points_balance FROM customers WHERE id='c1';"))
      .toEqual([{points_balance:4}]);
    expect(await returnLocalSale(database!, {...first,id:"retry-ret-loyalty-1"}))
      .toEqual({id:"ret-loyalty-1",duplicate:true});

    const second = {
      id:"ret-loyalty-2",tenantId:"t1",saleId:"s1",returnNumber:"RET-LOYALTY-2",
      branchId:"b1",warehouseId:"w1",refundAmount:15000,
      reason:"Sisa retur",restock:true,createdBy:"u1",createdAt:ts,
      items:[{id:"ri-loyalty-2",saleItemId:"si1",variantId:"v1",quantityMilli:1500,refundAmount:15000}],
    };
    expect(await returnLocalSale(database!, second)).toEqual({id:"ret-loyalty-2",duplicate:false});
    expect(await database!.query(
      "SELECT points, sale_return_id FROM loyalty_transactions WHERE sale_id='s1' AND type='reverse' ORDER BY sale_return_id;",
    )).toEqual([
      {points:-1,sale_return_id:"ret-loyalty-1"},
      {points:-4,sale_return_id:"ret-loyalty-2"},
    ]);
    expect(await database!.query("SELECT points_balance FROM customers WHERE id='c1';"))
      .toEqual([{points_balance:0}]);
    expect(await database!.query("SELECT status FROM sales WHERE id='s1';"))
      .toEqual([{status:"returned"}]);
  });

  it("records cash refunds as cash-out movements in the matching open session", async () => {
    const { ts } = await setup();
    await database!.query(
      `INSERT INTO cash_sessions (
        id, tenant_id, branch_id, cashier_id, opened_at, opening_cash
      ) VALUES ('cs1', 't1', 'b1', 'u1', ?, 100000) RETURNING id;`,
      [ts],
    );

    await expect(returnLocalSale(database!, {
      id:"ret-cash-missing",tenantId:"t1",saleId:"s1",returnNumber:"RET-CASH-0",
      branchId:"b1",warehouseId:"w1",refundAmount:3000,refundMethodId:"pm1",
      reason:"Barang rusak",restock:false,createdBy:"u1",createdAt:ts,
      items:[{id:"ri-cash-0",saleItemId:"si1",variantId:"v1",quantityMilli:300,refundAmount:3000}],
    })).rejects.toThrow(/sesi kas yang terbuka/);

    const result = await returnLocalSale(database!, {
      id:"ret-cash-1",tenantId:"t1",saleId:"s1",returnNumber:"RET-CASH-1",
      branchId:"b1",warehouseId:"w1",refundAmount:3000,refundMethodId:"pm1",
      cashSessionId:"cs1",reason:"Barang rusak",restock:false,createdBy:"u1",createdAt:ts,
      items:[{id:"ri-cash-1",saleItemId:"si1",variantId:"v1",quantityMilli:300,refundAmount:3000}],
    });
    expect(result).toEqual({id:"ret-cash-1",duplicate:false});
    expect(await database!.query(
      "SELECT type, amount, reason, cash_session_id FROM cash_movements WHERE id = 'sale-return-refund-ret-cash-1';",
    )).toEqual([{
      type:"cash_out",amount:3000,
      reason:"Pengembalian tunai retur RET-CASH-1",cash_session_id:"cs1",
    }]);
    expect(await returnLocalSale(database!, {
      id:"ret-cash-retry",tenantId:"t1",saleId:"s1",returnNumber:"RET-CASH-1",
      branchId:"b1",warehouseId:"w1",refundAmount:3000,refundMethodId:"pm1",
      cashSessionId:"cs1",reason:"Barang rusak",restock:false,createdBy:"u1",createdAt:ts,
      items:[{id:"ri-cash-retry",saleItemId:"si1",variantId:"v1",quantityMilli:300,refundAmount:3000}],
    })).toEqual({id:"ret-cash-1",duplicate:true});
    expect(await database!.query(
      "SELECT COUNT(*) AS count FROM cash_movements WHERE id = 'sale-return-refund-ret-cash-1';",
    )).toEqual([{count:1}]);
  });

  it("protects credit sales and enforces the active branch", async () => {
    const {ts} = await setup();
    const input = {tenantId:"t1",saleId:"s1",voidedAt:ts,voidedBy:"u1",reason:"Salah input"};
    await expect(voidLocalSale(database!, {...input,branchId:"b2"})).rejects.toThrow(/cabang/);
    await collectLocalReceivable(database!,{id:"pc",tenantId:"t1",receivableId:"ar1",paymentMethodId:"pm2",
      clientTxId:"collected",amount:1000,paidAt:ts,createdBy:"u1"});
    await expect(voidLocalSale(database!,input)).rejects.toThrow(/piutang/);
    expect(await database!.query("SELECT status FROM sales")).toEqual([{status:"completed"}]);
  });

  it("cancels uncollected debt and restores redeemed points exactly once",async()=>{
    const {ts}=await setup();
    await database!.exec(`UPDATE customers SET total_spent=20000 WHERE id='c1';
      INSERT INTO loyalty_transactions(id,tenant_id,customer_id,type,points,balance_after,sale_id,created_at)
      VALUES ('opening','t1','c1','adjust',10,10,NULL,'2026-12-17'),('spent','t1','c1','redeem',-4,6,'s1','2026-12-17');`);
    const input={tenantId:"t1",saleId:"s1",voidedAt:ts,voidedBy:"u1",reason:"Kesalahan"};
    await voidLocalSale(database!,input);
    expect((await voidLocalSale(database!,input)).duplicate).toBe(true);
    expect(await database!.query("SELECT points_balance,total_spent FROM customers")).toEqual([{points_balance:10,total_spent:0}]);
    expect(await database!.query("SELECT id FROM active_receivables")).toEqual([]);
    expect(await database!.query("SELECT id FROM receivables")).toEqual([{id:"ar1"}]);
    await expect(collectLocalReceivable(database!,{id:"pc",tenantId:"t1",receivableId:"ar1",paymentMethodId:"pm2",
      clientTxId:"cancelled",amount:1000,paidAt:ts,createdBy:"u1"})).rejects.toThrow(/Piutang/);
  });

  it("voids a completed sale once, restores stock, and settles its cash refund", async () => {
    const { ts } = await setup(false);
    await database!.query(`INSERT INTO stock_movements(id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,unit_cost,reference_type,reference_id,created_by,created_at)
      VALUES('sale-si1','t1','b1','w1','v1','sale',-2000,5000,'sale','s1','u1',?) RETURNING id;`, [ts]);
    await database!.query(
      `INSERT INTO cash_sessions (
        id, tenant_id, branch_id, cashier_id, opened_at, opening_cash
      ) VALUES ('cs-void', 't1', 'b1', 'u1', ?, 100000) RETURNING id;`,
      [ts],
    );
    await database!.query(
      `INSERT INTO loyalty_transactions (
        id, tenant_id, customer_id, type, points, balance_after,
        sale_id, created_by, created_at
      ) VALUES ('earn-void-s1', 't1', 'c1', 'earn', 5, 5, 's1', 'u1', ?) RETURNING id;`,
      [ts],
    );
    await database!.query(
      "UPDATE sales SET cash_session_id = 'cs-void' WHERE tenant_id = 't1' AND id = 's1' RETURNING id;",
    );
    await database!.query(
      `INSERT INTO sale_payments (
        id, tenant_id, sale_id, payment_method_id, type, amount, tendered, created_at
      ) VALUES ('sp-void', 't1', 's1', 'pm1', 'cash', 10000, 10000, ?) RETURNING id;`,
      [ts],
    );

    await expect(voidLocalSale(database!, {
      tenantId:"t1",saleId:"s1",voidedAt:ts,voidedBy:"u1",reason:"Salah input",
    })).rejects.toThrow(/sesi kas yang terbuka/);
    const result = await voidLocalSale(database!, {
      tenantId:"t1",saleId:"s1",voidedAt:ts,voidedBy:"u1",reason:"Salah input",
      cashSessionId:"cs-void",
    });
    expect(result).toEqual({saleId:"s1",duplicate:false});
    const report = await getLocalReportData(database!,{tenantId:"t1",userId:"u1",branchId:"b1",startDate:"2026-12-17",endDate:"2026-12-17"});
    expect(report.summary).toMatchObject({paidAtSale:0,grossSales:0,transactions:0});
    expect(await database!.query("SELECT status,void_reason FROM sales WHERE id='s1';"))
      .toEqual([{status:"voided",void_reason:"Salah input"}]);
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='w1' AND variant_id='v1';"))
      .toEqual([{quantity_milli:5000}]);
    expect(await database!.query(
      "SELECT type, amount FROM cash_movements WHERE id='sale-void-refund-s1';",
    )).toEqual([{type:"cash_out",amount:10000}]);
    expect(await database!.query(
      "SELECT COALESCE(SUM(sp.amount),0) AS total FROM sale_payments sp JOIN sales s ON s.id=sp.sale_id WHERE s.cash_session_id='cs-void' AND sp.type='cash';",
    )).toEqual([{total:10000}]);
    expect(await voidLocalSale(database!, {
      tenantId:"t1",saleId:"s1",voidedAt:ts,voidedBy:"u1",reason:"Retry",
      cashSessionId:"cs-void",
    })).toEqual({saleId:"s1",duplicate:true});
    expect(await database!.query(
      "SELECT COUNT(*) AS count FROM cash_movements WHERE id='sale-void-refund-s1';",
    )).toEqual([{count:1}]);
    expect(await database!.query(
      "SELECT points_balance FROM customers WHERE id='c1';",
    )).toEqual([{points_balance:0}]);
    expect(await database!.query(
      "SELECT type, points FROM loyalty_transactions WHERE sale_id='s1' ORDER BY type;",
    )).toEqual([{type:"earn",points:5},{type:"reverse",points:-5}]);
  });

  it("settles receivables idempotently and updates the sale due balance", async () => {
    const { ts } = await setup();
    const input = {
      id:"rp1",tenantId:"t1",receivableId:"ar1",paymentMethodId:"pm2",
      clientTxId:"collect-tx1",amount:4000,paidAt:ts,createdBy:"u1",
    };
    expect(await collectLocalReceivable(database!,input)).toEqual({id:"rp1",duplicate:false});
    expect(await collectLocalReceivable(database!,{...input,id:"retry"})).toEqual({id:"rp1",duplicate:true});
    const report = await getLocalReportData(database!,{tenantId:"t1",userId:"u1",branchId:"b1",startDate:"2026-12-17",endDate:"2026-12-17"});
    expect(report.summary).toMatchObject({outstandingAtSale:10000,currentOutstanding:6000,receivablesCollected:4000});
    expect(await database!.query("SELECT paid_amount,balance,status FROM receivables WHERE id='ar1';"))
      .toEqual([{paid_amount:4000,balance:6000,status:"partial"}]);
    expect(await database!.query("SELECT paid_amount,due_amount,payment_status FROM sales WHERE id='s1';"))
      .toEqual([{paid_amount:14000,due_amount:6000,payment_status:"partial"}]);
  });

  it("records earned and redeemed points in the same atomic transaction", async () => {
    const { ts } = await setup();
    expect(await recordLocalLoyaltyTransaction(database!, {
      id:"lt1",tenantId:"t1",customerId:"c1",type:"earn",points:10,createdBy:"u1",createdAt:ts,
    })).toEqual({id:"lt1",duplicate:false});
    expect(await redeemLocalLoyalty(database!, {
      id:"lr1",valueAmount:300,transaction:{
        id:"lt2",tenantId:"t1",customerId:"c1",type:"redeem",points:-3,
        saleId:"s1",createdBy:"u1",createdAt:ts,
      },
    })).toEqual({id:"lr1",duplicate:false});
    expect(await database!.query("SELECT points_balance FROM customers WHERE id='c1';"))
      .toEqual([{points_balance:7}]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM loyalty_redemptions WHERE id='lr1';"))
      .toEqual([{count:1}]);
    await expect(redeemLocalLoyalty(database!, {
      id:"lr2",valueAmount:100,transaction:{
        id:"lt3",tenantId:"t1",customerId:"c1",type:"redeem",points:-99,createdBy:"u1",createdAt:ts,
      },
    })).rejects.toThrow(/Saldo poin pelanggan tidak mencukupi/);
    expect(await database!.query("SELECT points_balance FROM customers WHERE id='c1';"))
      .toEqual([{points_balance:7}]);
  });
  it("rejects fractional Rupiah refund amounts before recording a return", async () => {
    const { ts } = await setup();
    await expect(returnLocalSale(database!, {
      id:"ret-fractional",tenantId:"t1",saleId:"s1",returnNumber:"RET-FRACTIONAL",
      branchId:"b1",warehouseId:"w1",refundAmount:1000.5,
      reason:"Barang rusak",restock:false,createdBy:"u1",createdAt:ts,
      items:[{id:"ri-fractional",saleItemId:"si1",variantId:"v1",quantityMilli:100,refundAmount:1000.5}],
    })).rejects.toThrow(/refundAmount harus berupa bilangan bulat nonnegatif/);
    expect(await database!.query("SELECT COUNT(*) AS count FROM sale_returns;"))
      .toEqual([{count:0}]);
  });
});
