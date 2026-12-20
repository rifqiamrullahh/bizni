import { describe, expect, it, vi } from "vitest";
import { saveLocalStocktakeCounts } from "./stocktake";
import type { SqliteMigrationAdapter } from "./migrations";

function databaseStub(): SqliteMigrationAdapter {
  return {
    exec: vi.fn(async () => undefined),
    query: vi.fn(async () => []),
    transaction: vi.fn(async (work) => work()),
  };
}

describe("stocktake count validation", () => {
  it("rejects negative physical quantities before opening a transaction", async () => {
    const db = databaseStub();
    await expect(saveLocalStocktakeCounts(db, {
      userId: "user", tenantId: "tenant", branchId: "branch", stocktakeId: "stocktake",
      counts: [{ itemId: "item", countedQuantityMilli: -1 }],
    })).rejects.toThrow(/nonnegatif/);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("rejects duplicate item IDs in a single count submission", async () => {
    const db = databaseStub();
    await expect(saveLocalStocktakeCounts(db, {
      userId: "user", tenantId: "tenant", branchId: "branch", stocktakeId: "stocktake",
      counts: [
        { itemId: "item", countedQuantityMilli: 1000 },
        { itemId: "item", countedQuantityMilli: 2000 },
      ],
    })).rejects.toThrow(/sekali/);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("rejects fractional milli-unit quantities", async () => {
    const db = databaseStub();
    await expect(saveLocalStocktakeCounts(db, {
      userId: "user", tenantId: "tenant", branchId: "branch", stocktakeId: "stocktake",
      counts: [{ itemId: "item", countedQuantityMilli: 1000.5 }],
    })).rejects.toThrow(/nonnegatif/);
    expect(db.transaction).not.toHaveBeenCalled();
  });
});


import { fileURLToPath } from "node:url";
import { afterEach } from "vitest";
import { createLocalStocktake, finalizeLocalStocktake } from "./stocktake";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { setupLocalBusiness } from "./setup";

describe("atomic local stocktake workflow", () => {
  let database: NodeSqliteAdapter | undefined;
  afterEach(() => database?.close());

  async function setup() {
    database = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(database, await readSqliteMigrations(directory));
    const createdAt = "2026-12-18T08:00:00.000Z";
    await setupLocalBusiness(database, {
      tenantId: "tenant-stocktake", tenantName: "Toko Contoh",
      profileId: "owner-stocktake", username: "pemilik", fullName: "Pemilik",
      passwordHash: "hash", pinHash: "pin-hash", recoverySecretHash: "b".repeat(64),
      roleId: "role-owner-stocktake", tenantUserId: "membership-owner-stocktake",
      branchId: "branch-stocktake", branchCode: "PST", branchName: "Cabang Utama",
      warehouseId: "warehouse-stocktake", warehouseCode: "UTAMA", warehouseName: "Gudang Utama",
      paymentMethodIds: { cash: "cash-stocktake", transfer: "transfer-stocktake", qris: "qris-stocktake" },
      createdAt,
    });
    await database.query(
      "INSERT INTO products(id,tenant_id,name,track_stock,status,created_at,updated_at) VALUES('product-stocktake','tenant-stocktake','Beras',1,'active',?,?) RETURNING id;",
      [createdAt, createdAt],
    );
    await database.query(
      "INSERT INTO product_variants(id,tenant_id,product_id,sku,name,cost_price,sell_price,status,created_at,updated_at) VALUES('variant-stocktake','tenant-stocktake','product-stocktake','BR-ST-001','5 kg',10000,15000,'active',?,?) RETURNING id;",
      [createdAt, createdAt],
    );
    await database.query(
      `INSERT INTO stock_movements(id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,reference_type,reference_id,note,created_by,created_at)
       VALUES('initial-stocktake','tenant-stocktake','branch-stocktake','warehouse-stocktake','variant-stocktake','initial',5000,'test','initial-stocktake','Stok awal','owner-stocktake',?) RETURNING id;`,
      [createdAt],
    );
    return {
      userId: "owner-stocktake", tenantId: "tenant-stocktake",
      branchId: "branch-stocktake",
    };
  }

  it("does not overwrite stock changed after the count session was opened", async () => {
    const identity = await setup();
    const session = await createLocalStocktake(database!, identity);
    const item = session.items[0]!;
    await saveLocalStocktakeCounts(database!, {
      ...identity, stocktakeId: session.id,
      counts: [{ itemId: item.id, countedQuantityMilli: 4000 }],
    });

    await database!.query(
      `INSERT INTO stock_movements(id,tenant_id,branch_id,warehouse_id,variant_id,movement_type,quantity_milli,reference_type,reference_id,note,created_by,created_at)
       VALUES('sale-during-stocktake','tenant-stocktake','branch-stocktake','warehouse-stocktake','variant-stocktake','sale',-1000,'test','sale-during-stocktake','Penjualan saat opname','owner-stocktake','2026-12-18T09:00:00.000Z') RETURNING id;`,
    );

    await expect(finalizeLocalStocktake(database!, {
      ...identity, stocktakeId: session.id,
    })).rejects.toThrow(/Stok berubah sejak sesi opname dibuat/);
    expect(await database!.query("SELECT status FROM stocktakes WHERE id=?;", [session.id]))
      .toEqual([{ status: "draft" }]);
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-stocktake' AND variant_id='variant-stocktake';"))
      .toEqual([{ quantity_milli: 4000 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM stock_movements WHERE movement_type='opname';"))
      .toEqual([{ count: 0 }]);
  });

  it("applies count differences once and makes finalization idempotent", async () => {
    const identity = await setup();
    const session = await createLocalStocktake(database!, identity);
    const item = session.items[0]!;
    await saveLocalStocktakeCounts(database!, {
      ...identity, stocktakeId: session.id,
      counts: [{ itemId: item.id, countedQuantityMilli: 4500 }],
    });

    expect(await finalizeLocalStocktake(database!, {
      ...identity, stocktakeId: session.id,
    })).toEqual({ completed: true, movements: 1, duplicate: false });
    expect(await finalizeLocalStocktake(database!, {
      ...identity, stocktakeId: session.id,
    })).toEqual({ completed: true, movements: 0, duplicate: true });
    expect(await database!.query("SELECT quantity_milli FROM stock_balances WHERE warehouse_id='warehouse-stocktake' AND variant_id='variant-stocktake';"))
      .toEqual([{ quantity_milli: 4500 }]);
    expect(await database!.query("SELECT COUNT(*) AS count FROM stock_movements WHERE movement_type='opname';"))
      .toEqual([{ count: 1 }]);
  });
});
