import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLocalWarehouse, createLocalStockTransfer, dispatchLocalStockTransfer, receiveLocalStockTransfer } from "./stock-transfer";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { setupLocalBusiness } from "./setup";
import type { SqliteMigrationAdapter } from "./migrations";

function databaseStub():SqliteMigrationAdapter{
  return {exec:vi.fn(async()=>undefined),query:vi.fn(async()=>[]),transaction:vi.fn(async work=>work())};
}
const base={userId:"user",tenantId:"tenant",branchId:"branch",clientTxId:"create-1",sourceWarehouseId:"source",destinationWarehouseId:"destination"};

describe("local stock transfer validation",()=>{
  it("rejects transfers between the same warehouse before opening a transaction",async()=>{
    const db=databaseStub();
    await expect(createLocalStockTransfer(db,{...base,destinationWarehouseId:"source",items:[{variantId:"variant",quantityMilli:1000}]})).rejects.toThrow(/berbeda/);
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it("rejects an empty transfer before opening a transaction",async()=>{
    const db=databaseStub();
    await expect(createLocalStockTransfer(db,{...base,items:[]})).rejects.toThrow(/1–5.000/);
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it("rejects duplicate variants in one transfer",async()=>{
    const db=databaseStub();
    await expect(createLocalStockTransfer(db,{...base,items:[{variantId:"v",quantityMilli:1000},{variantId:"v",quantityMilli:2000}]})).rejects.toThrow(/duplikat/);
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it("rejects zero, negative, fractional, and unsafe quantities",async()=>{
    for(const quantityMilli of [0,-1,1.5,Number.MAX_SAFE_INTEGER+1]){
      const db=databaseStub();
      await expect(createLocalStockTransfer(db,{...base,items:[{variantId:"v",quantityMilli}]})).rejects.toThrow(/milli-unit/);
      expect(db.transaction).not.toHaveBeenCalled();
    }
  });
  it("rejects empty or duplicate receipt lines before opening a transaction",async()=>{
    const db=databaseStub();
    await expect(receiveLocalStockTransfer(db,{...base,transferId:"transfer",clientTxId:"receipt-1",items:[]})).rejects.toThrow(/1–5.000/);
    await expect(receiveLocalStockTransfer(db,{...base,transferId:"transfer",clientTxId:"receipt-2",items:[{transferItemId:"i",quantityMilli:1000},{transferItemId:"i",quantityMilli:1000}]})).rejects.toThrow(/duplikat/);
    expect(db.transaction).not.toHaveBeenCalled();
  });
});

describe("atomic local warehouse transfer workflow",()=>{
  let database:NodeSqliteAdapter|undefined;
  afterEach(()=>database?.close());

  async function setup(){
    database=new NodeSqliteAdapter(":memory:");
    const directory=fileURLToPath(new URL("../sqlite/migrations/",import.meta.url));
    await applyMigrations(database,await readSqliteMigrations(directory));
    const ts="2026-12-18T08:00:00.000Z";
    await setupLocalBusiness(database,{
      tenantId:"tenant-1",tenantName:"Toko Contoh",profileId:"owner-1",username:"pemilik",fullName:"Pemilik",
      passwordHash:"hash",pinHash:"pin-hash",recoverySecretHash:"a".repeat(64),
      roleId:"role-owner",tenantUserId:"membership-owner",branchId:"branch-1",branchCode:"PST",branchName:"Cabang Utama",
      warehouseId:"warehouse-source",warehouseCode:"UTAMA",warehouseName:"Gudang Utama",
      paymentMethodIds:{cash:"cash",transfer:"transfer",qris:"qris"},createdAt:ts,
    });
    await database.query(
      "INSERT INTO products(id,tenant_id,name,track_stock,status,created_at,updated_at) VALUES('product-1','tenant-1','Beras',1,'active',?,?) RETURNING id;",
      [ts,ts],
    );
    await database.query(
      "INSERT INTO product_variants(id,tenant_id,product_id,sku,name,cost_price,sell_price,status,created_at,updated_at) VALUES('variant-1','tenant-1','product-1','BR-001','5 kg',10000,15000,'active',?,?) RETURNING id;",
      [ts,ts],
    );
    await database.query(
      `INSERT INTO stock_movements(id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,reference_type,reference_id,note,created_by,created_at)
       VALUES('initial-1','tenant-1','branch-1','warehouse-source','variant-1','initial',5000,'test','initial-1','Stok awal','owner-1',?) RETURNING id;`,
      [ts],
    );
    const warehouse=await createLocalWarehouse(database,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",code:"CADANGAN",name:"Gudang Cadangan",
    });
    return {ts,destinationWarehouseId:warehouse.id};
  }

  it("creates idempotent drafts, dispatches once, receives partially, then completes",async()=>{
    const {destinationWarehouseId}=await setup();
    const input={
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",clientTxId:"transfer-create-1",
      sourceWarehouseId:"warehouse-source",destinationWarehouseId,note:"Pindah stok",
      items:[{variantId:"variant-1",quantityMilli:4000}],
    };
    const transfer=await createLocalStockTransfer(database!,input);
    const retry=await createLocalStockTransfer(database!,input);
    expect(retry.id).toBe(transfer.id);
    await expect(createLocalStockTransfer(database!,{...input,items:[{variantId:"variant-1",quantityMilli:3000}]}))
      .rejects.toThrow(/ID transaksi pembuatan transfer/);

    expect(await dispatchLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",transferId:transfer.id,
    })).toEqual({dispatched:true,movements:1,duplicate:false});
    expect(await dispatchLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",transferId:transfer.id,
    })).toEqual({dispatched:true,movements:0,duplicate:true});
    expect(await database!.query("SELECT warehouse_id,quantity_milli FROM stock_balances ORDER BY CASE WHEN warehouse_id='warehouse-source' THEN 0 ELSE 1 END;"))
      .toEqual([{warehouse_id:"warehouse-source",quantity_milli:1000}]);

    const itemId=transfer.items[0]!.id;
    const receiptInput={
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",transferId:transfer.id,
      clientTxId:"receipt-1",items:[{transferItemId:itemId,quantityMilli:3000}],
    };
    expect(await receiveLocalStockTransfer(database!,receiptInput))
      .toEqual({received:true,completed:false,movements:1,duplicate:false});
    expect(await receiveLocalStockTransfer(database!,receiptInput))
      .toEqual({received:true,completed:false,movements:0,duplicate:true});
    await expect(receiveLocalStockTransfer(database!,{
      ...receiptInput,items:[{transferItemId:itemId,quantityMilli:2000}],
    })).rejects.toThrow(/ID transaksi penerimaan/);
    await expect(receiveLocalStockTransfer(database!,{
      ...receiptInput,clientTxId:"receipt-over",items:[{transferItemId:itemId,quantityMilli:2000}],
    })).rejects.toThrow(/melebihi sisa/);
    expect(await database!.query("SELECT COUNT(*) AS count FROM stock_transfer_receipts;"))
      .toEqual([{count:1}]);
    expect(await database!.query("SELECT warehouse_id,quantity_milli FROM stock_balances ORDER BY CASE WHEN warehouse_id='warehouse-source' THEN 0 ELSE 1 END;"))
      .toEqual([{warehouse_id:"warehouse-source",quantity_milli:1000},{warehouse_id:destinationWarehouseId,quantity_milli:3000}]);

    expect(await receiveLocalStockTransfer(database!,{
      ...receiptInput,clientTxId:"receipt-2",items:[{transferItemId:itemId,quantityMilli:1000}],
    })).toEqual({received:true,completed:true,movements:1,duplicate:false});
    expect(await database!.query("SELECT status FROM stock_transfers WHERE id=?;",[transfer.id]))
      .toEqual([{status:"completed"}]);
    expect(await database!.query("SELECT warehouse_id,quantity_milli FROM stock_balances ORDER BY CASE WHEN warehouse_id='warehouse-source' THEN 0 ELSE 1 END;"))
      .toEqual([{warehouse_id:"warehouse-source",quantity_milli:1000},{warehouse_id:destinationWarehouseId,quantity_milli:4000}]);
    expect(await database!.query("SELECT movement_type,quantity_milli FROM stock_movements WHERE reference_type IN ('stock_transfer','stock_transfer_receipt') ORDER BY movement_type,quantity_milli;"))
      .toEqual([{movement_type:"transfer_in",quantity_milli:1000},{movement_type:"transfer_in",quantity_milli:3000},{movement_type:"transfer_out",quantity_milli:-4000}]);
  });

  it("does not replay another branch's transfer or receipt by tenant-wide idempotency key",async()=>{
    const {destinationWarehouseId}=await setup();
    await database!.query(
      "INSERT INTO branches(id,tenant_id,code,name,status,created_at,updated_at) VALUES('branch-2','tenant-1','CBG-2','Cabang Kedua','active',?,?) RETURNING id;",
      ["2026-12-18T08:00:00.000Z","2026-12-18T08:00:00.000Z"],
    );
    await database!.query(
      "INSERT INTO warehouses(id,tenant_id,branch_id,code,name,is_default,status,created_at,updated_at) VALUES('warehouse-branch-2','tenant-1','branch-2','UTAMA-2','Gudang Cabang Kedua',1,'active',?,?) RETURNING id;",
      ["2026-12-18T08:00:00.000Z","2026-12-18T08:00:00.000Z"],
    );
    const transfer=await createLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",clientTxId:"cross-branch-transfer",
      sourceWarehouseId:"warehouse-source",destinationWarehouseId,
      items:[{variantId:"variant-1",quantityMilli:1000}],
    });
    await expect(createLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-2",clientTxId:"cross-branch-transfer",
      sourceWarehouseId:"warehouse-source",destinationWarehouseId,
      items:[{variantId:"variant-1",quantityMilli:1000}],
    })).rejects.toThrow(/cabang lain/);

    await dispatchLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",transferId:transfer.id,
    });
    const receipt={userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",transferId:transfer.id,
      clientTxId:"cross-branch-receipt",items:[{transferItemId:transfer.items[0]!.id,quantityMilli:1000}]};
    await receiveLocalStockTransfer(database!,receipt);
    await expect(receiveLocalStockTransfer(database!,{
      ...receipt,branchId:"branch-2",
    })).rejects.toThrow(/cabang lain/);
  });

  it("rejects dispatch if a warehouse was deactivated after the transfer draft was created",async()=>{
    const {destinationWarehouseId}=await setup();
    const transfer=await createLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",clientTxId:"transfer-inactive-source",
      sourceWarehouseId:"warehouse-source",destinationWarehouseId,
      items:[{variantId:"variant-1",quantityMilli:1000}],
    });
    await database!.query("UPDATE warehouses SET status='inactive' WHERE id='warehouse-source' RETURNING id;");
    await expect(dispatchLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",transferId:transfer.id,
    })).rejects.toThrow(/Gudang asal atau tujuan sudah tidak aktif/);
    expect(await database!.query("SELECT status FROM stock_transfers WHERE id=?;",[transfer.id]))
      .toEqual([{status:"draft"}]);
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-source' AND variant_id='variant-1';"))
      .toEqual([{quantity_milli:5000}]);
  });

  it("rejects receipt if destination warehouse was deactivated after dispatch",async()=>{
    const {destinationWarehouseId}=await setup();
    const transfer=await createLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",clientTxId:"transfer-inactive-destination",
      sourceWarehouseId:"warehouse-source",destinationWarehouseId,
      items:[{variantId:"variant-1",quantityMilli:1000}],
    });
    await dispatchLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",transferId:transfer.id,
    });
    await database!.query("UPDATE warehouses SET status='inactive' WHERE id=? RETURNING id;",[destinationWarehouseId]);
    await expect(receiveLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",transferId:transfer.id,
      clientTxId:"receipt-inactive-destination",
      items:[{transferItemId:transfer.items[0]!.id,quantityMilli:1000}],
    })).rejects.toThrow(/Gudang tujuan sudah tidak aktif/);
    expect(await database!.query("SELECT received_quantity_milli FROM stock_transfer_items WHERE transfer_id=?;",[transfer.id]))
      .toEqual([{received_quantity_milli:0}]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM stock_transfer_receipts WHERE transfer_id=?;",[transfer.id]))
      .toEqual([{count:0}]);
  });

  it("rejects dispatch when source stock is insufficient without changing balances or status",async()=>{
    const {destinationWarehouseId}=await setup();
    const transfer=await createLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",clientTxId:"transfer-short",
      sourceWarehouseId:"warehouse-source",destinationWarehouseId,
      items:[{variantId:"variant-1",quantityMilli:6000}],
    });
    await expect(dispatchLocalStockTransfer(database!,{
      userId:"owner-1",tenantId:"tenant-1",branchId:"branch-1",transferId:transfer.id,
    })).rejects.toThrow(/tidak cukup/);
    expect(await database!.query("SELECT status FROM stock_transfers WHERE id=?;",[transfer.id]))
      .toEqual([{status:"draft"}]);
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-source';"))
      .toEqual([{quantity_milli:5000}]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM stock_movements WHERE movement_type LIKE 'transfer_%';"))
      .toEqual([{count:0}]);
  });
});
