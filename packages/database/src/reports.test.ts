import { ShopLan,lanCall } from "./shop-lan";
import { deleteLocalSuspendedCart,listLocalSuspendedCarts } from "./suspended-carts";
import { fileURLToPath } from "node:url";
import { afterEach,describe,expect,it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { setupLocalBusiness } from "./setup";
import { getLocalReportData } from "./reports";
import { createLocalPurchaseOrder, payLocalSupplier, returnLocalPurchase } from "./purchasing";
import { createLocalBranch, saveLocalTeamRole, saveLocalTeamStaff } from "./team";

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

 it("pairs over HTTPS, restricts data and saves an idempotent LAN draft only",async()=>{
  await createDatabase();await addActivity();
  const server=new ShopLan();
  let active=true;
  try{
   const pair=await server.start("127.0.0.1",database!,{...owner,branchName:"Pusat"},()=>active);
   const search={action:"search",search:"KOPI-01"};
   const result=await lanCall(pair,search);
   expect(result.branch).toBe("Pusat");
   expect(result.products?.[0]).toMatchObject({sku:"KOPI-01",price:10000});
   expect(result.products?.[0]).not.toHaveProperty("costPrice");
   await expect(lanCall({...pair,token:"0".repeat(64)},search)).rejects.toThrow();
   await expect(lanCall({...pair,expires:1},search)).rejects.toThrow();
   await expect(lanCall({...pair,host:"8.8.8.8"},search)).rejects.toThrow();
   await expect(lanCall(pair,{action:"checkout"})).rejects.toThrow();
   const order={id:crypto.randomUUID(),label:"Pesanan 1",lines:[{variantId:"v1",quantityMilli:2000}]};
   const send={action:"send",order};
   const first=await lanCall(pair,send);
   expect(first.saved).toContain("Pesanan 1");
   expect(await lanCall(pair,send)).toEqual(first);
   await expect(lanCall(pair,{action:"send",order:{...order,label:"Berubah"}})).rejects.toThrow();
   await expect(lanCall(pair,{action:"send",order:{...order,id:crypto.randomUUID(),lines:[{variantId:"v1",quantityMilli:0}]}})).rejects.toThrow();
   const carts=await listLocalSuspendedCarts(database!,owner);
   expect(carts).toHaveLength(1);
   expect(carts[0]?.lines).toEqual(order.lines);
   expect((await lanCall(pair,search)).products).toEqual(result.products);
   expect((await lanCall(pair,{action:"track",id:order.id})).state).toBe("Menunggu kasir");
   await deleteLocalSuspendedCart(database!,{...owner,cartId:carts[0]!.id});
   const next=await server.start("127.0.0.1",database!,{...owner,branchName:"Pusat"},()=>active);
   expect((await lanCall(next,send)).state).toBe("Keranjang dihapus");
   expect(await listLocalSuspendedCarts(database!,owner)).toHaveLength(0);
   active=false;
   await expect(lanCall(next,search)).rejects.toThrow();
  }finally{server.stop();}
 });
 it("aggregates local sales, returns, product quantities, payment methods and cash activity",async()=>{
  await createDatabase();await addActivity();
  const report=await getLocalReportData(database!,{...owner,startDate:"2026-12-18",endDate:"2026-12-18"});
  expect(report.journal.debit).toBe(13600);
  expect(report.journal.credit).toBe(13600);
  expect(report.journal.rows.filter(r=>r.account==="Kas dan pembayaran nontunai").reduce((n,r)=>n+r.debit-r.credit,0)).toBe(report.funds.netMovement);
  expect(report.summary).toMatchObject({
   transactions:1,grossSales:10000,refunds:2000,netSales:8000,discounts:0,tax:0,
   paidAtSale:10000,outstandingAtSale:0,receivablesCreated:0,receivablesCollected:0,
   cashIn:500,cashOut:100,expenses:200,
  });
  expect(report.daily).toEqual([{date:"2026-12-18",transactions:1,grossSales:10000,refunds:2000,netSales:8000,paid:10000}]);
  expect(report.payments).toEqual([{methodName:"Tunai",type:"cash",amount:10000,transactionCount:1}]);
  expect(report.topProducts).toEqual([{productName:"Kopi",variantName:"250 gram",sku:"KOPI-01",quantityMilli:800,netSales:8000}]);
  expect(report.profit).toMatchObject({netMerchandise:8000,netCost:4800,grossProfit:3200,operatingExpenses:200,operatingProfit:3000});
  expect(report.funds).toMatchObject({saleReceipts:10000,manualCashIn:500,refundOut:2000,manualCashOut:100,expenses:200,totalIn:10500,totalOut:2300,netMovement:8200});
 });

 it("reports supplier ledgers once and shows present balances independently of date filters",async()=>{
  await createDatabase();await addActivity();
  const db=database!,ts="2026-12-17T18:00:00.000Z"; // Already 18 December WIB
  await db.query("INSERT INTO suppliers(id,tenant_id,name,created_at,updated_at) VALUES('sp','tenant-1','Supplier Kopi',?,?)",[ts,ts]);
  await createLocalPurchaseOrder(db,{id:"po",tenantId:owner.tenantId,branchId:owner.branchId,warehouseId:"warehouse-1",supplierId:"sp",
   clientTxId:"po-tx",poNumber:"PO-1",orderDate:"2026-12-18",dueDate:"2000-01-01",createdAt:ts,createdBy:owner.userId,
   subtotal:60000,discountAmount:0,additionalCost:0,taxAmount:0,grandTotal:60000,receiveImmediately:true,
   items:[{id:"pi",variantId:"v1",quantityMilli:10000,unitCost:6000,discountAmount:0,lineTotal:60000}]});
  for(const [id,amount,paidAt] of [["one",5000,"2026-12-18T01:00:00.000Z"],["two",10000,"2026-12-18T02:00:00.000Z"],["later",10000,"2026-12-19T01:00:00.000Z"]] as const){
   await payLocalSupplier(db,{id,tenantId:owner.tenantId,purchaseId:"po",paymentMethodId:"transfer",clientTxId:"pay-"+id,amount,paidAt,createdBy:owner.userId});
  }
  await returnLocalPurchase(db,{id:"pr",tenantId:owner.tenantId,purchaseId:"po",clientTxId:"return-po",returnNumber:"RET-PO-1",warehouseId:"warehouse-1",
   totalAmount:6000,reason:"Rusak",createdBy:owner.userId,createdAt:"2026-12-18T04:00:00.000Z",
   items:[{id:"pri",purchaseItemId:"pi",variantId:"v1",quantityMilli:1000,amount:6000}]});
  const report=await getLocalReportData(db,{...owner,startDate:"2026-12-18",endDate:"2026-12-18"});
  expect(report.purchasing).toMatchObject({orders:1,orderedAmount:60000,paidInPeriod:15000,returnedInPeriod:6000,balance:29000,overdueBalance:29000});
  expect(report.purchasing.suppliers).toHaveLength(1);
  expect(report.journal.rows.find(row=>row.event==="Barang diterima")).toMatchObject({debit:60000});
  expect(report.journal.rows.find(row=>row.event==="Retur pembelian")).toMatchObject({debit:6000});
  expect(report.journal.credit).toBe(report.journal.debit);
  expect(report.funds.supplierPayments).toBe(15000);
  expect(report.profit.operatingProfit).toBe(3000);
  expect(report.stock).toMatchObject({knownValue:55200,missingCostRows:0,warehouseCount:1});
  expect(report.stock.rows[0]).toMatchObject({quantityMilli:9200,value:55200});
  const later=await getLocalReportData(db,{...owner,startDate:"2026-12-19",endDate:"2026-12-19"});
  expect(later.purchasing).toMatchObject({orders:0,orderedAmount:0,paidInPeriod:10000,returnedInPeriod:0,balance:29000});
 });

 it("isolates stock valuation by branch, exposes missing cost and fractional quantities, and enforces staff scope",async()=>{
  await createDatabase();await addActivity();
  const db=database!,ts="2026-12-18T00:00:00.000Z";
  const branch=await createLocalBranch(db,{...owner,code:"B2",name:"Cabang 2"});
  const warehouse=(await db.query<{id:string}>("SELECT id FROM warehouses WHERE branch_id=?",[branch.id]))[0]!.id;
  await db.query("INSERT INTO product_variants(id,tenant_id,product_id,sku,name,cost_price,sell_price,status,created_at,updated_at) VALUES('v2','tenant-1','p1','NO-COST','Tanpa modal',0,10000,'active',?,?)",[ts,ts]);
  for(const [id,variant,qty] of [["warehouse-1","v1",2300],["warehouse-1","v2",1000],[warehouse,"v1",500]] as const){
   await db.query("INSERT INTO stock_movements(id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,reference_type,reference_id,created_at) VALUES(?, 'tenant-1',?,?,?,'adjustment_in',?,'manual_adjustment',?,?)",[id+variant,id==="warehouse-1"?owner.branchId:branch.id,id,variant,qty,id+variant,ts]);
  }
  const date={startDate:"2026-12-18",endDate:"2026-12-18"};
  const first=await getLocalReportData(db,{...owner,...date});
  expect(first.stock).toMatchObject({knownValue:15000,missingCostRows:1,negativeRows:0});
  expect(first.stock.rows.find(row=>row.sku==="NO-COST")?.value).toBeNull();
  const second=await getLocalReportData(db,{...owner,...date,branchId:branch.id});
  expect(second.branch.name).toBe("Cabang 2");
  expect(second.stock).toMatchObject({knownValue:3000,missingCostRows:0,negativeRows:0});
  expect(second.summary.transactions).toBe(0);
  expect(second.purchasing.balance).toBe(0);
  const role=await saveLocalTeamRole(db,{...owner,name:"Petugas laporan",permissions:["reports.view"]});
  const staff=await saveLocalTeamStaff(db,{...owner,username:"reporter",fullName:"Petugas",passwordHash:"test-hash",roleId:role.id,branchIds:[owner.branchId]});
  expect((await getLocalReportData(db,{...owner,...date,userId:staff.id})).branch.id).toBe(owner.branchId);
  await expect(getLocalReportData(db,{...owner,...date,userId:staff.id,branchId:branch.id})).rejects.toThrow(/akses ke cabang/);
 });

 async function financeSale(id:string,inclusive:boolean,cost=1001){
  const db=database!,ts="2026-12-19T01:00:00.000Z",base=inclusive?11100:10000;
  await db.query(`INSERT INTO sales(id,tenant_id,client_tx_id,invoice_number,branch_id,warehouse_id,cashier_id,status,payment_status,
    subtotal,taxable_amount,tax_rate_bp,tax_inclusive,tax_amount,shipping_fee,grand_total,paid_amount,tendered_amount,change_amount,due_amount,total_cost,created_at)
    VALUES(?,'tenant-1',?,?,'branch-1','warehouse-1','owner-1','completed','paid',?,?,1100,?,1100,500,11600,11600,11600,0,0,?,?)`,
    [id,id+"-tx",id+"-inv",base,base,inclusive?1:0,cost*3,ts]);
  await db.query(`INSERT INTO sale_items(id,tenant_id,sale_id,variant_id,product_name,variant_name,sku,quantity_milli,unit_price,unit_cost,line_subtotal,line_total)
    VALUES(?,'tenant-1',?,'v1','Kopi','250 gram','KOPI-01',3000,?,?,?,?)`,[id+"-item",id,Math.round(base/3),cost,base,base]);
  await db.query("INSERT INTO sale_payments(id,tenant_id,sale_id,payment_method_id,type,amount,tendered,created_at) VALUES(?,'tenant-1',?,'transfer','transfer',11600,11600,?)",[id+"-payment",id,ts]);
 }
 it("allocates tax and restored historical costs across partial refunds, including non-restocked goods",async()=>{
  await createDatabase();await addActivity();
  const db=database!;
  for(const id of ["inc","exc"]){
   await financeSale(id,id==="inc");
   for(let j=0;j<3;j++){
    const rid=id+"-"+j,ts="2026-12-"+(20+j)+"T01:00:00.000Z";
    await db.query("INSERT INTO sale_returns(id,tenant_id,sale_id,return_number,branch_id,warehouse_id,refund_amount,reason,restock,created_by,created_at) VALUES(?,'tenant-1',?,?,'branch-1','warehouse-1',3700,'Uji',?,'owner-1',?)",[rid,id,rid,j===1?0:1,ts]);
    await db.query("INSERT INTO sale_return_items(id,tenant_id,sale_return_id,sale_item_id,variant_id,quantity_milli,refund_amount) VALUES(?,'tenant-1',?,?,'v1',1000,3700)",[rid+"-item",rid,id+"-item"]);
   }
  }
  await db.query("UPDATE product_variants SET cost_price=9000 WHERE id='v1'");
  const sold=await getLocalReportData(db,{...owner,startDate:"2026-12-19",endDate:"2026-12-19"});
  expect(sold.profit).toMatchObject({merchandiseSales:20000,salesCost:6006,shippingIncome:1000,netTax:2200,operatingProfit:14994});
  const split=await getLocalReportData(db,{...owner,startDate:"2026-12-21",endDate:"2026-12-21"});
  expect(split.profit).toMatchObject({merchandiseReturns:6666,restoredReturnCost:0,netTax:-734,operatingProfit:-6666});
  const full=await getLocalReportData(db,{...owner,startDate:"2026-12-19",endDate:"2026-12-22"});
  expect(full.profit).toMatchObject({netMerchandise:0,salesCost:6006,restoredReturnCost:4004,netCost:2002,netTax:0,shippingIncome:1000,operatingProfit:-1002});
  expect(full.funds).toMatchObject({saleReceipts:23200,refundOut:22200,netMovement:1000});
 });
 it("recognizes later voids on their event date and withholds uncertain profit when cost is zero",async()=>{
  await createDatabase();await addActivity();
  const db=database!;
  await financeSale("void",false);
  await db.query("UPDATE sales SET status='voided',voided_at='2026-12-20T01:00:00.000Z',voided_by='owner-1',void_reason='Uji batal' WHERE id='void'");
  const original=await getLocalReportData(db,{...owner,startDate:"2026-12-19",endDate:"2026-12-19"});
  expect(original.profit).toMatchObject({netMerchandise:10000,netCost:3003,operatingProfit:7497});
  expect(original.funds.saleReceipts).toBe(11600);
  const later=await getLocalReportData(db,{...owner,startDate:"2026-12-20",endDate:"2026-12-20"});
  expect(later.profit).toMatchObject({merchandiseVoids:10000,restoredVoidCost:3003,netTax:-1100,operatingProfit:-7497});
  expect(later.funds.voidRefundOut).toBe(11600);
  await financeSale("unknown-cost",true,0);
  const missing=await getLocalReportData(db,{...owner,startDate:"2026-12-19",endDate:"2026-12-19"});
  expect(missing.profit).toMatchObject({missingCostLines:1,grossProfit:null,operatingProfit:null});
 });
 it("does not count mirrored cash reversals twice",async()=>{
  await createDatabase();await addActivity();
  const db=database!;
  await db.query("INSERT INTO cash_movements(id,tenant_id,cash_session_id,type,amount,reason,created_by,created_at) VALUES('sale-return-refund-return-1','tenant-1','cash-session-1','cash_out',2000,'Retur','owner-1','2026-12-18T03:00:00.000Z')");
  const ts="2026-12-18T05:00:00.000Z";
  await db.query("INSERT INTO suppliers(id,tenant_id,name,created_at,updated_at) VALUES('mirror-sp','tenant-1','Supplier',?,?)",[ts,ts]);
  await createLocalPurchaseOrder(db,{id:"mirror-po",tenantId:owner.tenantId,branchId:owner.branchId,warehouseId:"warehouse-1",supplierId:"mirror-sp",
   clientTxId:"mirror-tx",poNumber:"PO-M",orderDate:"2026-12-18",createdAt:ts,createdBy:owner.userId,subtotal:6000,discountAmount:0,additionalCost:0,taxAmount:0,grandTotal:6000,
   items:[{id:"mirror-item",variantId:"v1",quantityMilli:1000,unitCost:6000,discountAmount:0,lineTotal:6000}]});
  await payLocalSupplier(db,{id:"mirror-pay",tenantId:owner.tenantId,branchId:owner.branchId,cashSessionId:"cash-session-1",purchaseId:"mirror-po",paymentMethodId:"cash",clientTxId:"mirror-payment",amount:3000,paidAt:ts,createdBy:owner.userId});
  const report=await getLocalReportData(db,{...owner,startDate:"2026-12-18",endDate:"2026-12-18"});
  expect(report.summary.cashOut).toBe(5100);
  expect(report.funds).toMatchObject({refundOut:2000,manualCashOut:100,supplierPayments:3000,totalOut:5300});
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
