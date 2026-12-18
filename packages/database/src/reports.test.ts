import { fileURLToPath } from "node:url";
import { afterEach,describe,expect,it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { setupLocalBusiness } from "./setup";
import { getLocalReportData } from "./reports";

describe("offline local reports",()=>{
 let database:NodeSqliteAdapter|undefined;
 afterEach(()=>database?.close());
 async function createDatabase(){
  database=new NodeSqliteAdapter(":memory:");
  const directory=fileURLToPath(new URL("../sqlite/migrations/",import.meta.url));
  await applyMigrations(database,await readSqliteMigrations(directory));
  await setupLocalBusiness(database,{
   tenantId:"tenant-1",tenantName:"Toko Contoh",profileId:"owner-1",username:"pemilik",fullName:"Pemilik",
   passwordHash:"hash",pinHash:"pin-hash",recoverySecretHash:"a".repeat(64),
   roleId:"role-owner",tenantUserId:"membership-owner",branchId:"branch-1",branchCode:"PST",branchName:"Cabang Utama",
   warehouseId:"warehouse-1",warehouseCode:"UTAMA",warehouseName:"Gudang Utama",
   paymentMethodIds:{cash:"cash",transfer:"transfer",qris:"qris"},createdAt:"2026-12-18T00:00:00.000Z",
  });
 }
 const owner={userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1"};
 async function addActivity(){
  const ts="2026-12-18T01:00:00.000Z";
  await database!.query("INSERT INTO products(id,tenant_id,name,track_stock,status,created_at,updated_at) VALUES('p1','tenant-1','Kopi',1,'active',?,?) RETURNING id;",[ts,ts]);
  await database!.query("INSERT INTO product_variants(id,tenant_id,product_id,sku,name,cost_price,sell_price,status,created_at,updated_at) VALUES('v1','tenant-1','p1','KOPI-01','250 gram',6000,10000,'active',?,?) RETURNING id;",[ts,ts]);
  await database!.query(
   `INSERT INTO sales(id,tenant_id,client_tx_id,invoice_number,branch_id,warehouse_id,cashier_id,status,payment_status,
    subtotal,item_discount_total,transaction_discount,taxable_amount,tax_rate_bp,tax_inclusive,tax_amount,shipping_fee,
    grand_total,paid_amount,tendered_amount,change_amount,due_amount,total_cost,created_at)
    VALUES('sale-1','tenant-1','tx-1','INV-001','branch-1','warehouse-1','owner-1','completed','paid',
    10000,0,0,10000,0,0,0,0,10000,10000,10000,0,0,6000,? ) RETURNING id;`,[ts]);
  await database!.query(
   `INSERT INTO sale_items(id,tenant_id,sale_id,variant_id,product_name,variant_name,sku,quantity_milli,unit_price,price_tier,unit_cost,line_subtotal,discount_amount,line_total)
    VALUES('item-1','tenant-1','sale-1','v1','Kopi','250 gram','KOPI-01',1000,10000,'retail',6000,10000,0,10000) RETURNING id;`);
  await database!.query(
   `INSERT INTO sale_payments(id,tenant_id,sale_id,payment_method_id,type,amount,tendered,created_at)
    VALUES('payment-1','tenant-1','sale-1','cash','cash',10000,10000,?) RETURNING id;`,[ts]);
  await database!.query(
   `INSERT INTO sale_returns(id,tenant_id,sale_id,return_number,branch_id,warehouse_id,refund_amount,reason,restock,created_by,created_at)
    VALUES('return-1','tenant-1','sale-1','RET-001','branch-1','warehouse-1',2000,'Barang rusak',1,'owner-1','2026-12-18T03:00:00.000Z') RETURNING id;`);
  await database!.query(
   `INSERT INTO sale_return_items(id,tenant_id,sale_return_id,sale_item_id,variant_id,quantity_milli,refund_amount)
    VALUES('return-item-1','tenant-1','return-1','item-1','v1',200,2000) RETURNING id;`);
  await database!.query(
   `INSERT INTO cash_sessions(id,tenant_id,branch_id,cashier_id,opened_at,opening_cash)
    VALUES('cash-session-1','tenant-1','branch-1','owner-1',?,100000) RETURNING id;`,[ts]);
  for(const [id,type,amount] of [["cash-in","cash_in",500],["cash-out","cash_out",100],["expense","expense",200]] as const){
   await database!.query(
    "INSERT INTO cash_movements(id,tenant_id,cash_session_id,type,amount,reason,created_by,created_at) VALUES(?,?,?,?,?,?,?,?) RETURNING id;",
    [id,"tenant-1","cash-session-1",type,amount,type,"owner-1","2026-12-18T04:00:00.000Z"]);
  }
 }

 it("aggregates local sales, returns, product quantities, payment methods and cash activity",async()=>{
  await createDatabase();await addActivity();
  const report=await getLocalReportData(database!,{...owner,startDate:"2026-12-18",endDate:"2026-12-18"});
  expect(report.summary).toMatchObject({
   transactions:1,grossSales:10000,refunds:2000,netSales:8000,discounts:0,tax:0,
   paidAtSale:10000,outstandingAtSale:0,receivablesCreated:0,receivablesCollected:0,
   cashIn:500,cashOut:100,expenses:200,
  });
  expect(report.daily).toEqual([{date:"2026-12-18",transactions:1,grossSales:10000,refunds:2000,netSales:8000,paid:10000}]);
  expect(report.payments).toEqual([{methodName:"Tunai",type:"cash",amount:10000,transactionCount:1}]);
  expect(report.topProducts).toEqual([{productName:"Kopi",variantName:"250 gram",sku:"KOPI-01",quantityMilli:800,netSales:8000}]);
 });

 it("returns empty totals for an empty date range",async()=>{
  await createDatabase();
  const report=await getLocalReportData(database!,{...owner,startDate:"2026-12-18",endDate:"2026-12-18"});
  expect(report.summary.transactions).toBe(0);
  expect(report.summary.netSales).toBe(0);
  expect(report.daily).toEqual([]);
  expect(report.payments).toEqual([]);
  expect(report.topProducts).toEqual([]);
 });

 it("rejects invalid, reversed, and excessively long date ranges",async()=>{
  await createDatabase();
  await expect(getLocalReportData(database!,{...owner,startDate:"2026-02-31",endDate:"2026-03-01"})).rejects.toThrow(/format/);
  await expect(getLocalReportData(database!,{...owner,startDate:"2026-12-19",endDate:"2026-12-18"})).rejects.toThrow(/sebelum/);
  await expect(getLocalReportData(database!,{...owner,startDate:"2025-01-01",endDate:"2026-01-02"})).rejects.toThrow(/maksimal/);
 });

 it("requires report permission and access to the requested branch",async()=>{
  await createDatabase();
  await expect(getLocalReportData(database!,{...owner,userId:"unknown",startDate:"2026-12-18",endDate:"2026-12-18"}))
   .rejects.toThrow(/akses aktif/);
  await expect(getLocalReportData(database!,{...owner,branchId:"branch-unknown",startDate:"2026-12-18",endDate:"2026-12-18"}))
   .rejects.toThrow(/Cabang tidak ditemukan/);
 });
});
