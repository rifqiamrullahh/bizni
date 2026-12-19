import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { closeLocalCashSession, getLocalCashSession, listLocalCashSessionHistory, listLocalCashSessionMovements, openLocalCashSession, recordLocalCashMovement, reviewLocalCashReconciliation } from "./cash";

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
    return ts;
  }

  it("opens a cash session, records cash movements, and closes with expected balance", async () => {
    const ts = await setup();
    const opened = await openLocalCashSession(database!, {
      id:"cs1",tenantId:"t1",branchId:"b1",cashierId:"u1",openedAt:ts,openingCash:100000,
    });
    expect(opened).toEqual({id:"cs1",duplicate:false});
    await expect(getLocalCashSession(database!, {userId:"u1",tenantId:"t1",branchId:"b1"})).resolves.toEqual({
      id:"cs1", openingCash:100000, openedAt:ts,
    });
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
    await expect(getLocalCashSession(database!, {userId:"u1",tenantId:"t1",branchId:"b1"})).resolves.toBeNull();
    expect(await closeLocalCashSession(database!, {
      tenantId:"t1",cashSessionId:"cs1",closedAt:ts,closedBy:"u1",countedCash:105000,
    })).toEqual({id:"cs1",expectedCash:105000,duplicate:true});
    const history = await listLocalCashSessionHistory(database!, {userId:"u1",tenantId:"t1",branchId:"b1"});
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({id:"cs1",cashierName:"Admin",openingCash:100000,cashIn:20000,expenses:15000,expectedCash:105000,countedCash:105000,difference:0,reviewId:null});
    await expect(reviewLocalCashReconciliation(database!, {id:"cr1",tenantId:"t1",userId:"u1",branchId:"b1",cashSessionId:"cs1",reviewedAt:ts,note:"Kas dan bukti sesuai"})).resolves.toEqual({id:"cr1",duplicate:false});
    await expect(reviewLocalCashReconciliation(database!, {id:"cr2",tenantId:"t1",userId:"u1",branchId:"b1",cashSessionId:"cs1",reviewedAt:ts,note:"Kas dan bukti sesuai"})).resolves.toEqual({id:"cr1",duplicate:true});
    await expect(reviewLocalCashReconciliation(database!, {id:"cr3",tenantId:"t1",userId:"u1",branchId:"b1",cashSessionId:"cs1",reviewedAt:ts,note:"Pemeriksaan berbeda"})).rejects.toThrow(/tidak dapat diubah/);
    const reviewed = await listLocalCashSessionHistory(database!, {userId:"u1",tenantId:"t1",branchId:"b1"});
    expect(reviewed[0]).toMatchObject({reviewId:"cr1",reviewerName:"Admin",reviewNote:"Kas dan bukti sesuai"});
    await expect(database!.query("UPDATE cash_reconciliation_reviews SET note='diubah' WHERE id='cr1';")).rejects.toThrow(/immutable/);
    await expect(database!.query("DELETE FROM cash_reconciliation_reviews WHERE id='cr1';")).rejects.toThrow(/immutable/);
    const movements = await listLocalCashSessionMovements(database!, {
      userId:"u1",tenantId:"t1",branchId:"b1",cashSessionId:"cs1",
    });
    expect(movements).toHaveLength(2);
    expect(movements).toEqual(expect.arrayContaining([
      expect.objectContaining({id:"cm1",type:"cash_in",amount:20000,reason:"Tambah modal",createdByName:"Admin"}),
      expect.objectContaining({id:"cm2",type:"expense",amount:15000,reason:"Beli kebutuhan toko",createdByName:"Admin"}),
    ]));
    await expect(listLocalCashSessionMovements(database!, {
      userId:"u1",tenantId:"t1",branchId:"wrong-branch",cashSessionId:"cs1",
    })).rejects.toThrow();

    await expect(recordLocalCashMovement(database!, {
      id:"cm3",tenantId:"t1",cashSessionId:"cs1",type:"cash_in",amount:1000,
      reason:"Setelah tutup",createdBy:"u1",createdAt:ts,
    })).rejects.toThrow(/sudah ditutup/);
  });

  it("rejects reconciliation reviews on open sessions", async () => {
    const ts = await setup();
    await openLocalCashSession(database!, {id:"cs-open",tenantId:"t1",branchId:"b1",cashierId:"u1",openedAt:ts,openingCash:1000});
    await expect(reviewLocalCashReconciliation(database!, {id:"cr-open",tenantId:"t1",userId:"u1",branchId:"b1",cashSessionId:"cs-open",reviewedAt:ts,note:"Sudah dicek"})).rejects.toThrow(/setelah sesi kas ditutup/);
  });

  it("filters cash history by inclusive opening dates and rejects invalid ranges", async () => {
    await setup();
    await openLocalCashSession(database!, {
      id:"cs-old",tenantId:"t1",branchId:"b1",cashierId:"u1",
      openedAt:"2026-12-15T09:00:00.000Z",openingCash:10000,
    });
    await closeLocalCashSession(database!, {
      tenantId:"t1",cashSessionId:"cs-old",closedAt:"2026-12-15T17:00:00.000Z",closedBy:"u1",countedCash:10000,
    });
    await openLocalCashSession(database!, {
      id:"cs-middle",tenantId:"t1",branchId:"b1",cashierId:"u1",
      openedAt:"2026-12-17T09:00:00.000Z",openingCash:20000,
    });
    await closeLocalCashSession(database!, {
      tenantId:"t1",cashSessionId:"cs-middle",closedAt:"2026-12-17T17:00:00.000Z",closedBy:"u1",countedCash:20000,
    });
    await openLocalCashSession(database!, {
      id:"cs-new",tenantId:"t1",branchId:"b1",cashierId:"u1",
      openedAt:"2026-12-19T09:00:00.000Z",openingCash:30000,
    });
    const filtered = await listLocalCashSessionHistory(database!, {
      userId:"u1",tenantId:"t1",branchId:"b1",
      startDate:"2026-12-16",endDate:"2026-12-18",
    });
    expect(filtered.map(row => row.id)).toEqual(["cs-middle"]);
    await expect(listLocalCashSessionHistory(database!, {
      userId:"u1",tenantId:"t1",branchId:"b1",startDate:"2026-12-20",endDate:"2026-12-18",
    })).rejects.toThrow(/Tanggal awal tidak boleh melewati tanggal akhir/);
    await expect(listLocalCashSessionHistory(database!, {
      userId:"u1",tenantId:"t1",branchId:"b1",startDate:"2026-02-30",
    })).rejects.toThrow(/Filter tanggal kas tidak valid/);
    await expect(listLocalCashSessionHistory(database!, {
      userId:"u1",tenantId:"t1",branchId:"wrong-branch",startDate:"2026-12-16",
    })).rejects.toThrow();
  });

  it("rejects fractional and negative Rupiah values before opening or recording cash", async () => {
    const ts = await setup();
    await expect(openLocalCashSession(database!, {
      id:"cs-invalid",tenantId:"t1",branchId:"b1",cashierId:"u1",openedAt:ts,openingCash:1.5,
    })).rejects.toThrow(/Modal awal harus berupa bilangan Rupiah bulat nonnegatif/);
    await expect(recordLocalCashMovement(database!, {
      id:"cm-invalid",tenantId:"t1",cashSessionId:"missing",type:"cash_in",amount:-1,
      reason:"Invalid",createdBy:"u1",createdAt:ts,
    })).rejects.toThrow(/Nominal kas harus berupa bilangan Rupiah bulat positif/);
    await expect(closeLocalCashSession(database!, {
      tenantId:"t1",cashSessionId:"missing",closedAt:ts,closedBy:"u1",countedCash:-1,
    })).rejects.toThrow(/Uang fisik saat tutup kas harus berupa bilangan Rupiah bulat nonnegatif/);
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

  it("requires cash.manage permission before recording a reconciliation review", async () => {
    const ts = await setup();
    await database!.query(
      "INSERT INTO profiles(id,username,full_name,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?) RETURNING id;",
      ["u2","staff","Staff","hash",ts,ts],
    );
    await database!.query(
      "INSERT INTO roles(id,tenant_id,code,name,is_owner,is_system,created_at,updated_at) VALUES(?,?,?,?,0,0,?,?) RETURNING id;",
      ["r2","t1","staff","Staff",ts,ts],
    );
    await database!.query(
      "INSERT INTO tenant_users(id,tenant_id,user_id,role_id,status,all_branches,created_at,updated_at) VALUES(?,?,?,?, 'active',1,?,?) RETURNING id;",
      ["tu2","t1","u2","r2",ts,ts],
    );
    await openLocalCashSession(database!, {
      id:"cs-permission",tenantId:"t1",branchId:"b1",cashierId:"u1",openedAt:ts,openingCash:1000,
    });
    await closeLocalCashSession(database!, {
      tenantId:"t1",cashSessionId:"cs-permission",closedAt:ts,closedBy:"u1",countedCash:1000,
    });

    await expect(reviewLocalCashReconciliation(database!, {
      id:"cr-forbidden",tenantId:"t1",userId:"u2",branchId:"b1",
      cashSessionId:"cs-permission",reviewedAt:ts,note:"Tidak punya izin kas",
    })).rejects.toThrow();
    await expect(database!.query("SELECT id FROM cash_reconciliation_reviews WHERE cash_session_id='cs-permission';"))
      .resolves.toEqual([]);
  });

  it("does not allow a reconciliation review from a different branch context", async () => {
    const ts = await setup();
    await database!.query(
      "INSERT INTO branches(id,tenant_id,code,name,created_at,updated_at) VALUES(?,?,?,?,?,?) RETURNING id;",
      ["b2","t1","CAB2","Cabang Dua",ts,ts],
    );
    await openLocalCashSession(database!, {
      id:"cs-branch",tenantId:"t1",branchId:"b1",cashierId:"u1",openedAt:ts,openingCash:1000,
    });
    await closeLocalCashSession(database!, {
      tenantId:"t1",cashSessionId:"cs-branch",closedAt:ts,closedBy:"u1",countedCash:1000,
    });

    await expect(reviewLocalCashReconciliation(database!, {
      id:"cr-wrong-branch",tenantId:"t1",userId:"u1",branchId:"b2",
      cashSessionId:"cs-branch",reviewedAt:ts,note:"Pemeriksaan cabang lain",
    })).rejects.toThrow(/tidak ditemukan/);
    await expect(database!.query("SELECT id FROM cash_reconciliation_reviews WHERE cash_session_id='cs-branch';"))
      .resolves.toEqual([]);
  });

});
