import { fileURLToPath } from "node:url";
import { afterEach,describe,expect,it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { setupLocalBusiness } from "./setup";
import { collectLocalReceivable } from "./settlements";
import { getLocalReceivableDetail,listLocalReceivablePaymentMethods,listLocalReceivables } from "./receivables";

describe("local receivables and collections",()=>{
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
  await database.query(
   `INSERT INTO customers(id,tenant_id,name,whatsapp,is_member,created_at,updated_at)
    VALUES('customer-1','tenant-1','Pelanggan A','081234567890',0,'2026-12-18','2026-12-18') RETURNING id;`);
  await database.query(
   `INSERT INTO sales(id,tenant_id,client_tx_id,invoice_number,branch_id,warehouse_id,cashier_id,customer_id,status,payment_status,
    subtotal,item_discount_total,transaction_discount,taxable_amount,tax_rate_bp,tax_inclusive,tax_amount,shipping_fee,
    grand_total,paid_amount,tendered_amount,change_amount,due_amount,total_cost,created_at)
    VALUES('sale-1','tenant-1','tx-1','INV-001','branch-1','warehouse-1','owner-1','customer-1','completed','unpaid',
    10000,0,0,10000,0,0,0,0,10000,0,0,0,10000,6000,'2026-12-18T01:00:00.000Z') RETURNING id;`);
  await database.query(
   `INSERT INTO receivables(id,tenant_id,customer_id,sale_id,branch_id,original_amount,paid_amount,status,due_date,created_at,updated_at)
    VALUES('receivable-1','tenant-1','customer-1','sale-1','branch-1',10000,0,'open','2026-12-25','2026-12-18T01:00:00.000Z','2026-12-18T01:00:00.000Z') RETURNING id;`);
 }
 const owner={userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1"};
 it("lists open debt, detail, payment methods and payment history",async()=>{
  await createDatabase();
  const rows=await listLocalReceivables(database!,owner);
  expect(rows).toEqual([expect.objectContaining({id:"receivable-1",invoiceNumber:"INV-001",customerName:"Pelanggan A",
   originalAmount:10000,paidAmount:0,balance:10000,status:"open",dueDate:"2026-12-25",paymentCount:0})]);
  expect(await listLocalReceivables(database!,{...owner,status:"paid"})).toEqual([]);
  expect(await listLocalReceivables(database!,{...owner,search:"Pelanggan A"})).toHaveLength(1);
  expect(await listLocalReceivablePaymentMethods(database!,owner)).toEqual(expect.arrayContaining([
   expect.objectContaining({id:"cash",name:"Tunai"}),expect.objectContaining({id:"transfer",name:"Transfer"}),
  ]));
  expect(await getLocalReceivableDetail(database!,{...owner,receivableId:"receivable-1"}))
   .toMatchObject({balance:10000,status:"open",customerWhatsapp:"081234567890",payments:[]});
 });

 it("collects partial payments and completes the balance atomically",async()=>{
  await createDatabase();
  const input={id:"payment-1",tenantId:"tenant-1",receivableId:"receivable-1",paymentMethodId:"transfer",
   clientTxId:"collect-1",amount:4000,reference:"TRX-001",paidAt:"2026-12-18T02:00:00.000Z",createdBy:"owner-1"};
  expect(await collectLocalReceivable(database!,input)).toEqual({id:"payment-1",duplicate:false});
  expect(await collectLocalReceivable(database!,input)).toEqual({id:"payment-1",duplicate:true});
  await expect(collectLocalReceivable(database!,{...input,amount:3000}))
   .rejects.toThrow(/berbeda/);
  expect(await getLocalReceivableDetail(database!,{...owner,receivableId:"receivable-1"}))
   .toMatchObject({paidAmount:4000,balance:6000,status:"partial",payments:[expect.objectContaining({amount:4000,methodName:"Transfer"})]});
  expect(await database!.query("SELECT paid_amount,due_amount FROM sales WHERE id='sale-1';"))
   .toEqual([{paid_amount:4000,due_amount:6000}]);
  expect(await collectLocalReceivable(database!,{...input,id:"payment-2",clientTxId:"collect-2",amount:6000,reference:"TRX-002"}))
   .toEqual({id:"payment-2",duplicate:false});
  expect(await getLocalReceivableDetail(database!,{...owner,receivableId:"receivable-1"}))
   .toMatchObject({paidAmount:10000,balance:0,status:"paid",paymentCount:2});
  await expect(collectLocalReceivable(database!,{...input,id:"payment-3",clientTxId:"collect-3",amount:1}))
   .rejects.toThrow(/melebihi saldo/);
 });

 it("records cash receivable collections in the open cash ledger",async()=>{
  await createDatabase();
  await database!.query(
   `INSERT INTO cash_sessions(id,tenant_id,branch_id,cashier_id,opened_at,opening_cash)
    VALUES('cash-session-1','tenant-1','branch-1','owner-1','2026-12-18T01:00:00.000Z',50000) RETURNING id;`);
  await expect(collectLocalReceivable(database!,{
   id:"cash-payment-1",tenantId:"tenant-1",receivableId:"receivable-1",paymentMethodId:"cash",
   clientTxId:"cash-collect-1",amount:2500,paidAt:"2026-12-18T02:00:00.000Z",createdBy:"owner-1",
  })).rejects.toThrow(/sesi kas yang terbuka/);
  expect(await collectLocalReceivable(database!,{
   id:"cash-payment-1",tenantId:"tenant-1",receivableId:"receivable-1",paymentMethodId:"cash",
   clientTxId:"cash-collect-1",amount:2500,paidAt:"2026-12-18T02:00:00.000Z",createdBy:"owner-1",cashSessionId:"cash-session-1",
  })).toEqual({id:"cash-payment-1",duplicate:false});
  expect(await database!.query("SELECT type,amount,reason FROM cash_movements WHERE id='receivable-cash-cash-payment-1';"))
   .toEqual([{type:"cash_in",amount:2500,reason:"Penerimaan piutang receivable-1"}]);
 });
 it("enforces branch and permission checks",async()=>{
  await createDatabase();
  await expect(listLocalReceivables(database!,{...owner,branchId:"unknown"})).rejects.toThrow(/Cabang tidak ditemukan/);
  await expect(listLocalReceivables(database!,{...owner,userId:"unknown"})).rejects.toThrow(/akses aktif/);
 });
});
