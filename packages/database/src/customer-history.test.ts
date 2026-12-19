import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { saveLocalCustomer, listLocalCustomerSaleHistory } from "./customers";

describe("offline customer transaction history", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());
  async function setup() {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    const ts = "2026-12-19T08:00:00.000Z";
    await database.query("INSERT INTO tenants(id,name,created_at,updated_at) VALUES(?,?,?,?);", ["tenant-1","Toko",ts,ts]);
    await database.query("INSERT INTO branches(id,tenant_id,code,name,created_at,updated_at) VALUES(?,?,?,?,?,?);", ["branch-1","tenant-1","PST","Pusat",ts,ts]);
    await database.query("INSERT INTO branches(id,tenant_id,code,name,created_at,updated_at) VALUES(?,?,?,?,?,?);", ["branch-2","tenant-1","CAB","Cabang",ts,ts]);
    await database.query("INSERT INTO profiles(id,username,full_name,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?);", ["user-1","owner","Pemilik","hash",ts,ts]);
    await database.query("INSERT INTO roles(id,tenant_id,code,name,is_owner,is_system,created_at,updated_at) VALUES(?,?,?,?,1,1,?,?);", ["role-1","tenant-1","owner","Pemilik",ts,ts]);
    await database.query("INSERT INTO tenant_users(id,tenant_id,user_id,role_id,status,all_branches,created_at,updated_at) VALUES(?,?,?,?,'active',1,?,?);", ["tu-1","tenant-1","user-1","role-1",ts,ts]);
    await database.query("INSERT INTO warehouses(id,tenant_id,branch_id,code,name,created_at,updated_at) VALUES(?,?,?,?,?,?,?);", ["wh-1","tenant-1","branch-1","MAIN","Gudang Pusat",ts,ts]);
    await database.query("INSERT INTO warehouses(id,tenant_id,branch_id,code,name,created_at,updated_at) VALUES(?,?,?,?,?,?,?);", ["wh-2","tenant-1","branch-2","MAIN2","Gudang Cabang",ts,ts]);
    return {ts};
  }
  async function insertSale(id:string, customerId:string, branchId:string, warehouseId:string, invoice:string, ts:string) {
    await database!.query(`INSERT INTO sales(
      id,tenant_id,client_tx_id,invoice_number,branch_id,warehouse_id,cashier_id,customer_id,
      status,payment_status,price_tier,subtotal,item_discount_total,transaction_discount,taxable_amount,
      tax_rate_bp,tax_inclusive,tax_amount,shipping_fee,grand_total,paid_amount,tendered_amount,
      change_amount,due_amount,total_cost,source,created_at
    ) VALUES(?,?,?,?,?,?,?,?,'completed','paid','retail',100,0,0,100,0,0,0,0,100,100,100,0,0,50,'offline',?);`,
    [id,"tenant-1","tx-"+id,invoice,branchId,warehouseId,"user-1",customerId,ts]);
  }
  it("lists only the active branch transactions and returns payment balances", async () => {
    const {ts} = await setup();
    const customer = await saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{name:"Rina"}});
    await insertSale("sale-1",customer.id,"branch-1","wh-1","INV-001",ts);
    await insertSale("sale-2",customer.id,"branch-2","wh-2","INV-002",ts);
    const rows = await listLocalCustomerSaleHistory(database!,{userId:"user-1",tenantId:"tenant-1",branchId:"branch-1",customerId:customer.id});
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({id:"sale-1",invoiceNumber:"INV-001",branchName:"Pusat",grandTotal:100,paidAmount:100,dueAmount:0});
  });
  it("requires sales.view and rejects missing customers", async () => {
    await setup();
    const customer = await saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{name:"Rina"}});
    await database!.query("UPDATE roles SET is_owner=0 WHERE id='role-1';");
    await expect(listLocalCustomerSaleHistory(database!,{userId:"user-1",tenantId:"tenant-1",branchId:"branch-1",customerId:customer.id})).rejects.toThrow(/izin/);
    await database!.query("UPDATE roles SET is_owner=1 WHERE id='role-1';");
    await expect(listLocalCustomerSaleHistory(database!,{userId:"user-1",tenantId:"tenant-1",branchId:"branch-1",customerId:"missing"})).rejects.toThrow(/Pelanggan tidak ditemukan/);
  });
});
