import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { listLocalCustomers, listLocalPosCustomers, saveLocalCustomer } from "./customers";

describe("offline customer management", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());
  async function setup() {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    const ts = "2026-12-18T08:00:00.000Z";
    await database.query("INSERT INTO tenants(id,name,created_at,updated_at) VALUES(?,?,?,?);",["tenant-1","Toko",ts,ts]);
    await database.query("INSERT INTO branches(id,tenant_id,code,name,created_at,updated_at) VALUES(?,?,?,?,?,?);",["branch-1","tenant-1","PST","Pusat",ts,ts]);
    await database.query("INSERT INTO profiles(id,username,full_name,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?);",["user-1","owner","Pemilik","hash",ts,ts]);
    await database.query("INSERT INTO roles(id,tenant_id,code,name,is_owner,is_system,created_at,updated_at) VALUES(?,?,?,?,1,1,?,?);",["role-1","tenant-1","owner","Pemilik",ts,ts]);
    await database.query("INSERT INTO tenant_users(id,tenant_id,user_id,role_id,status,all_branches,created_at,updated_at) VALUES(?,?,?,?,'active',1,?,?);",["tu-1","tenant-1","user-1","role-1",ts,ts]);
    return {ts};
  }
  it("creates, searches, and updates a customer without changing ledger balances",async()=>{
    await setup();
    const created=await saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{
      name:"Rina",whatsapp:"+628123456789",email:"rina@example.com",address:"Sokaraja",
      memberNumber:"MBR-001",isMember:true,creditLimit:500000,note:"Pelanggan tetap",
    }});
    expect(created.created).toBe(true);
    const found=await listLocalCustomers(database!,{userId:"user-1",tenantId:"tenant-1",search:"Rina"});
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({name:"Rina",whatsapp:"+628123456789",memberNumber:"MBR-001",isMember:true,pointsBalance:0,totalSpent:0});
    await saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{id:created.id,name:"Rina Amalia",whatsapp:"+628123456789",isMember:true}});
    const updated=await listLocalCustomers(database!,{userId:"user-1",tenantId:"tenant-1",search:"Amalia"});
    expect(updated).toHaveLength(1);
    expect(updated[0]?.totalSpent).toBe(0);
  });
  it("allows POS customer lookup with POS permission and branch scope",async()=>{
    const {ts}=await setup();
    await saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{
      name:"Mira Member",whatsapp:"081234567890",isMember:true,
    }});
    const found=await listLocalPosCustomers(database!,{
      userId:"user-1",tenantId:"tenant-1",branchId:"branch-1",search:"Mira",
    });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({name:"Mira Member",isMember:true});
    await expect(listLocalPosCustomers(database!,{
      userId:"user-1",tenantId:"tenant-1",branchId:"missing-branch",
    })).rejects.toThrow(/Cabang/);
  });
  it("rejects invalid WhatsApp and duplicate active WhatsApp numbers",async()=>{
    await setup();
    await expect(saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{name:"A",whatsapp:"123-abc"}})).rejects.toThrow(/WhatsApp/);
    await saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{name:"Ayu",whatsapp:"081234567890"}});
    await expect(saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{name:"Budi",whatsapp:"081234567890"}})).rejects.toThrow();
  });
  it("requires owner authorization before listing or writing customer data",async()=>{
    await setup();
    await database!.query("UPDATE roles SET is_owner=0 WHERE id='role-1';");
    await expect(listLocalCustomers(database!,{userId:"user-1",tenantId:"tenant-1"})).rejects.toThrow(/izin/);
    await expect(saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{name:"Tanpa izin"}})).rejects.toThrow(/izin/);
  });
});
