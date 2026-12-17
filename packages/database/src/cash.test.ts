import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { closeLocalCashSession, openLocalCashSession, recordLocalCashMovement } from "./cash";

describe("local cash-session workflows", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  async function setup() {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    const ts = "2026-12-17T10:00:00.000Z";
    await database.query("INSERT INTO tenants(id,name,created_at,updated_at) VALUES(?,?,?,?) RETURNING id;", ["t1","Toko",ts,ts]);
    await database.query("INSERT INTO profiles(id,username,full_name,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?) RETURNING id;", ["u1","admin","Admin","hash",ts,ts]);
    await database.query("INSERT INTO branches(id,tenant_id,code,name,created_at,updated_at) VALUES(?,?,?,?,?,?) RETURNING id;", ["b1","t1","PST","Pusat",ts,ts]);
    await database.query("INSERT INTO roles(id,tenant_id,code,name,is_owner,is_system,created_at,updated_at) VALUES(?,?,?,?,1,1,?,?) RETURNING id;", ["r1","t1","owner","Pemilik",ts,ts]);
    await database.query("INSERT INTO tenant_users(id,tenant_id,user_id,role_id,status,all_branches,created_at,updated_at) VALUES(?,?,?,?, 'active',1,?,?) RETURNING id;", ["tu1","t1","u1","r1",ts,ts]);
    await database.query("INSERT INTO roles(id,tenant_id,code,name,is_owner,is_system,created_at,updated_at) VALUES(?,?,?,?,1,1,?,?) RETURNING id;", ["role-owner","t1","owner","Pemilik",ts,ts]);
    await database.query("INSERT INTO tenant_users(id,tenant_id,user_id,role_id,status,all_branches,created_at,updated_at) VALUES(?,?,?,?, 'active',1,?,?) RETURNING id;", ["membership-1","t1","u1","role-owner",ts,ts]);
    return ts;
  }

  it("opens a cash session, records cash movements, and closes with expected balance", async () => {
    const ts = await setup();
    const opened = await openLocalCashSession(database!, {
      id:"cs1",tenantId:"t1",branchId:"b1",cashierId:"u1",openedAt:ts,openingCash:100000,
    });
    expect(opened).toEqual({id:"cs1",duplicate:false});
    expect(await openLocalCashSession(database!, {
      id:"cs1",tenantId:"t1",branchId:"b1",cashierId:"u1",openedAt:ts,openingCash:100000,
    })).toEqual({id:"cs1",duplicate:true});

    await recordLocalCashMovement(database!, {
      id:"cm1",tenantId:"t1",cashSessionId:"cs1",type:"cash_in",amount:20000,
      reason:"Tambah modal",createdBy:"u1",createdAt:ts,
    });
    await recordLocalCashMovement(database!, {
      id:"cm2",tenantId:"t1",cashSessionId:"cs1",type:"expense",amount:15000,
      reason:"Beli kebutuhan toko",createdBy:"u1",createdAt:ts,
    });
    expect(await recordLocalCashMovement(database!, {
      id:"cm1",tenantId:"t1",cashSessionId:"cs1",type:"cash_in",amount:20000,
      reason:"Tambah modal",createdBy:"u1",createdAt:ts,
    })).toEqual({id:"cm1",duplicate:true});

    expect(await closeLocalCashSession(database!, {
      tenantId:"t1",cashSessionId:"cs1",closedAt:ts,closedBy:"u1",countedCash:105000,
    })).toEqual({id:"cs1",expectedCash:105000,duplicate:false});
    expect(await closeLocalCashSession(database!, {
      tenantId:"t1",cashSessionId:"cs1",closedAt:ts,closedBy:"u1",countedCash:105000,
    })).toEqual({id:"cs1",expectedCash:105000,duplicate:true});
    await expect(recordLocalCashMovement(database!, {
      id:"cm3",tenantId:"t1",cashSessionId:"cs1",type:"cash_in",amount:1000,
      reason:"Setelah tutup",createdBy:"u1",createdAt:ts,
    })).rejects.toThrow(/sudah ditutup/);
  });

  it("rejects a second open session for the same cashier and branch", async () => {
    const ts = await setup();
    await openLocalCashSession(database!, {
      id:"cs1",tenantId:"t1",branchId:"b1",cashierId:"u1",openedAt:ts,openingCash:0,
    });
    await expect(openLocalCashSession(database!, {
      id:"cs2",tenantId:"t1",branchId:"b1",cashierId:"u1",openedAt:ts,openingCash:0,
    })).rejects.toThrow();
  });
});
