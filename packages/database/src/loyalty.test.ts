import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { listLocalMemberships, saveLocalMembership, getLocalLoyaltyRules, saveLocalLoyaltyRules, listLocalCustomerLoyaltyHistory, redeemLocalCustomerPoints, expireLocalLoyaltyPoints } from "./loyalty";
import { saveLocalCustomer } from "./customers";

describe("offline membership and loyalty services", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());
  async function setup() {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    const ts = "2026-12-19T08:00:00.000Z";
    await database.query("INSERT INTO tenants(id,name,created_at,updated_at) VALUES(?,?,?,?);", ["tenant-1","Toko",ts,ts]);
    await database.query("INSERT INTO profiles(id,username,full_name,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?);", ["user-1","owner","Pemilik","hash",ts,ts]);
    await database.query("INSERT INTO roles(id,tenant_id,code,name,is_owner,is_system,created_at,updated_at) VALUES(?,?,?,?,1,1,?,?);", ["role-1","tenant-1","owner","Pemilik",ts,ts]);
    await database.query("INSERT INTO tenant_users(id,tenant_id,user_id,role_id,status,all_branches,created_at,updated_at) VALUES(?,?,?,?,'active',1,?,?);", ["tu-1","tenant-1","user-1","role-1",ts,ts]);
    return {ts};
  }
  it("creates and updates membership tiers", async () => {
    await setup();
    const created = await saveLocalMembership(database!, {userId:"user-1",tenantId:"tenant-1",membership:{name:"Gold",minTotalSpent:1000000,discountBp:500,pointMultiplierBp:15000}});
    expect(created.created).toBe(true);
    await expect(listLocalMemberships(database!,{userId:"user-1",tenantId:"tenant-1"})).resolves.toMatchObject([{name:"Gold",customerCount:0}]);
    await saveLocalMembership(database!,{userId:"user-1",tenantId:"tenant-1",membership:{id:created.id,name:"Platinum",minTotalSpent:2000000,discountBp:1000,pointMultiplierBp:20000}});
    await expect(listLocalMemberships(database!,{userId:"user-1",tenantId:"tenant-1"})).resolves.toMatchObject([{name:"Platinum"}]);
  });
  it("validates and persists loyalty rules", async () => {
    await setup();
    await expect(getLocalLoyaltyRules(database!,{userId:"user-1",tenantId:"tenant-1"})).resolves.toMatchObject({isActive:false,spendPerPoint:10000,pointValue:100});
    const rules = {isActive:true,spendPerPoint:5000,pointValue:200,minRedeemPoints:50,maxRedeemBp:2500,expiryDays:365};
    await expect(saveLocalLoyaltyRules(database!,{userId:"user-1",tenantId:"tenant-1",rules})).resolves.toEqual(rules);
    await expect(getLocalLoyaltyRules(database!,{userId:"user-1",tenantId:"tenant-1"})).resolves.toEqual(rules);
    await expect(saveLocalLoyaltyRules(database!,{userId:"user-1",tenantId:"tenant-1",rules:{...rules,spendPerPoint:0}})).rejects.toThrow(/Belanja per poin/);
  });
  it("reads the append-only point ledger and preserves the customer balance", async () => {
    const {ts} = await setup();
    const customer = await saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{name:"Rina",isMember:true}});
    await database!.query("INSERT INTO loyalty_transactions(id,tenant_id,customer_id,type,points,balance_after,note,created_by,created_at) VALUES(?,?,?,'earn',25,25,?,?,?);",["lt-1","tenant-1",customer.id,"Bonus pembukaan","user-1",ts]);
    const history = await listLocalCustomerLoyaltyHistory(database!,{userId:"user-1",tenantId:"tenant-1",customerId:customer.id});
    expect(history).toMatchObject([{id:"lt-1",type:"earn",points:25,balanceAfter:25,note:"Bonus pembukaan",createdByName:"Pemilik"}]);
    await expect(database!.query("SELECT points_balance FROM customers WHERE id=?;",[customer.id])).resolves.toEqual([{points_balance:25}]);
    await expect(database!.query("UPDATE loyalty_transactions SET note='ubah' WHERE id='lt-1';")).rejects.toThrow(/append-only/);
    await expect(listLocalCustomerLoyaltyHistory(database!,{userId:"user-1",tenantId:"tenant-1",customerId:"missing"})).rejects.toThrow(/Pelanggan tidak ditemukan/);
  });
  it("redeems customer points atomically and makes retries idempotent", async () => {
    const {ts} = await setup();
    const customer = await saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{name:"Rina",isMember:true}});
    await database!.query("INSERT INTO loyalty_rules(id,tenant_id,is_active,spend_per_point,point_value,min_redeem_points,max_redeem_bp,created_at,updated_at) VALUES('rule-1','tenant-1',1,10000,100,10,5000,?,?);",[ts,ts]);
    await database!.query("INSERT INTO loyalty_transactions(id,tenant_id,customer_id,type,points,balance_after,created_by,created_at) VALUES('earn-1','tenant-1',?,'earn',50,50,'user-1',?);",[customer.id,ts]);
    const input = {id:"reward-001",userId:"user-1",tenantId:"tenant-1",customerId:customer.id,points:20,note:"Tukar voucher toko",createdAt:ts};
    await expect(redeemLocalCustomerPoints(database!,input)).resolves.toMatchObject({id:"reward-001",duplicate:false,valueAmount:2000,balanceAfter:30});
    await expect(redeemLocalCustomerPoints(database!,input)).resolves.toMatchObject({id:"reward-001",duplicate:true,valueAmount:2000});
    await expect(database!.query("SELECT points_balance FROM customers WHERE id=?;",[customer.id])).resolves.toEqual([{points_balance:30}]);
    await expect(database!.query("SELECT points,value_amount FROM loyalty_redemptions WHERE id='reward-001';")).resolves.toEqual([{points:20,value_amount:2000}]);
    await expect(redeemLocalCustomerPoints(database!,{...input,id:"reward-002",points:40})).rejects.toThrow(/tidak mencukupi/);
    await expect(redeemLocalCustomerPoints(database!,{...input,id:"reward-003",points:5})).rejects.toThrow(/minimal penukaran/);
  });
  it("expires untouched expired earning lots once and preserves the append-only balance", async () => {
    const {ts} = await setup();
    const customer = await saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{name:"Rina",isMember:true}});
    await database!.query(
      `INSERT INTO loyalty_transactions(id,tenant_id,customer_id,type,points,balance_after,expires_at,created_by,created_at)
       VALUES('earn-expired','tenant-1',?,'earn',25,25,'2026-12-18T00:00:00.000Z','user-1',?);`,
      [customer.id,"2026-11-01T08:00:00.000Z"],
    );
    await expect(expireLocalLoyaltyPoints(database!,{tenantId:"tenant-1",now:ts}))
      .resolves.toEqual({expiredLots:1,expiredPoints:25,skippedLots:0});
    await expect(database!.query("SELECT points_balance FROM customers WHERE id=?;",[customer.id]))
      .resolves.toEqual([{points_balance:0}]);
    await expect(database!.query("SELECT type,points,balance_after FROM loyalty_transactions WHERE id='loyalty-expire-earn-expired';"))
      .resolves.toEqual([{type:"expire",points:-25,balance_after:0}]);
    await expect(expireLocalLoyaltyPoints(database!,{tenantId:"tenant-1",now:ts}))
      .resolves.toEqual({expiredLots:0,expiredPoints:0,skippedLots:0});
  });

  it("does not expire an earning lot after a later redemption because its remaining points are ambiguous", async () => {
    const {ts} = await setup();
    const customer = await saveLocalCustomer(database!,{userId:"user-1",tenantId:"tenant-1",customer:{name:"Dina",isMember:true}});
    await database!.query(
      `INSERT INTO loyalty_transactions(id,tenant_id,customer_id,type,points,balance_after,expires_at,created_by,created_at)
       VALUES('earn-part-used','tenant-1',?,'earn',50,50,'2026-12-18T00:00:00.000Z','user-1','2026-11-01T08:00:00.000Z');`,
      [customer.id],
    );
    await database!.query(
      `INSERT INTO loyalty_transactions(id,tenant_id,customer_id,type,points,balance_after,created_by,created_at)
       VALUES('redeem-part-used','tenant-1',?,'redeem',-5,45,'user-1','2026-12-01T08:00:00.000Z');`,
      [customer.id],
    );
    await expect(expireLocalLoyaltyPoints(database!,{tenantId:"tenant-1",now:ts}))
      .resolves.toEqual({expiredLots:0,expiredPoints:0,skippedLots:0});
    await expect(database!.query("SELECT points_balance FROM customers WHERE id=?;",[customer.id]))
      .resolves.toEqual([{points_balance:45}]);
  });

  it("requires loyalty.manage for membership and rules writes", async () => {
    await setup();
    await database!.query("UPDATE roles SET is_owner=0 WHERE id='role-1';");
    await expect(saveLocalMembership(database!,{userId:"user-1",tenantId:"tenant-1",membership:{name:"Silver",minTotalSpent:0,discountBp:0,pointMultiplierBp:10000}})).rejects.toThrow(/izin/);
    await expect(saveLocalLoyaltyRules(database!,{userId:"user-1",tenantId:"tenant-1",rules:{isActive:true,spendPerPoint:10000,pointValue:100,minRedeemPoints:0,maxRedeemBp:5000,expiryDays:null}})).rejects.toThrow(/izin/);
  });
});
