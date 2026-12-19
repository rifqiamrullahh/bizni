import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyMigrations } from "./migrations";
import { readSqliteMigrations } from "./migration-files";
import { NodeSqliteAdapter } from "./node-sqlite";
import { setupLocalBusiness } from "./setup";
import { deleteLocalSuspendedCart, listLocalSuspendedCarts, saveLocalSuspendedCart } from "./suspended-carts";
import type { SqliteMigrationAdapter } from "./migrations";

function stub(): SqliteMigrationAdapter {
  return {
    exec: vi.fn(async () => undefined),
    query: vi.fn(async () => []),
    transaction: vi.fn(async (work) => work()),
  };
}

const scope = { userId: "owner-1", tenantId: "tenant-1", branchId: "branch-1" };

describe("suspended POS cart validation", () => {
  it("rejects empty, duplicate, and invalid quantity lines before transaction", async () => {
    for (const lines of [
      [],
      [{ variantId: "v", quantityMilli: 1000 }, { variantId: "v", quantityMilli: 2000 }],
      [{ variantId: "v", quantityMilli: 0 }],
    ]) {
      const db = stub();
      await expect(saveLocalSuspendedCart(db, { ...scope, label: "Pesanan", lines })).rejects.toThrow();
      expect(db.transaction).not.toHaveBeenCalled();
    }
  });
});

describe("local suspended POS carts", () => {
  let db: NodeSqliteAdapter | undefined;
  afterEach(() => db?.close());

  async function setup() {
    db = new NodeSqliteAdapter(":memory:");
    const directory = fileURLToPath(new URL("../sqlite/migrations/", import.meta.url));
    await applyMigrations(db, await readSqliteMigrations(directory));
    const now = "2026-12-20T00:00:00.000Z";
    await setupLocalBusiness(db, {
      tenantId: "tenant-1", tenantName: "Toko Contoh", profileId: "owner-1", username: "pemilik", fullName: "Pemilik",
      passwordHash: "hash", pinHash: "pin-hash", recoverySecretHash: "a".repeat(64),
      roleId: "role-owner", tenantUserId: "membership-owner", branchId: "branch-1", branchCode: "PST", branchName: "Cabang Utama",
      warehouseId: "warehouse-1", warehouseCode: "UTAMA", warehouseName: "Gudang Utama",
      paymentMethodIds: { cash: "cash", transfer: "transfer", qris: "qris" }, createdAt: now,
    });
    await db.query(
      "INSERT INTO products(id,tenant_id,name,track_stock,status,created_at,updated_at) VALUES('product-1','tenant-1','Kopi',1,'active',?,?) RETURNING id;",
      [now, now],
    );
    await db.query(
      "INSERT INTO product_variants(id,tenant_id,product_id,sku,name,cost_price,sell_price,status,created_at,updated_at) VALUES('variant-1','tenant-1','product-1','KP-001','250 gr',10000,15000,'active',?,?) RETURNING id;",
      [now, now],
    );
  }

  it("saves, lists, and deletes a cart without creating a sale", async () => {
    await setup();
    const saved = await saveLocalSuspendedCart(db!, {
      ...scope, label: "Pesanan WA", lines: [{ variantId: "variant-1", quantityMilli: 2000 }], note: "Ambil sore",
    });
    expect(saved.label).toBe("Pesanan WA");
    expect(await listLocalSuspendedCarts(db!, scope)).toHaveLength(1);
    expect(await db!.query("SELECT COUNT(*) AS count FROM sales;")).toEqual([{ count: 0 }]);
    await expect(deleteLocalSuspendedCart(db!, { ...scope, cartId: saved.id })).resolves.toEqual({ deleted: true });
    expect(await listLocalSuspendedCarts(db!, scope)).toHaveLength(0);
  });

  it("rejects listing carts outside the user's authorized branch or tenant", async () => {
    await setup();
    await saveLocalSuspendedCart(db!, {
      ...scope, label: "Pesanan", lines: [{ variantId: "variant-1", quantityMilli: 1000 }],
    });

    await expect(listLocalSuspendedCarts(db!, { ...scope, branchId: "other-branch" }))
      .rejects.toThrow("Cabang tidak ditemukan atau tidak aktif.");
    await expect(listLocalSuspendedCarts(db!, { ...scope, tenantId: "other-tenant" }))
      .rejects.toThrow("Pengguna tidak memiliki akses aktif ke usaha ini.");
  });
});
