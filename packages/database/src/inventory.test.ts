import { describe, expect, it, vi } from "vitest";
import { adjustLocalStock } from "./inventory";
import type { SqliteMigrationAdapter } from "./migrations";

function databaseStub(): SqliteMigrationAdapter {
  return {
    exec: vi.fn(async () => undefined),
    query: vi.fn(async () => []),
    transaction: vi.fn(async (work) => work()),
  };
}

describe("local inventory adjustment validation", () => {
  it("rejects zero stock changes before opening a transaction", async () => {
    const db = databaseStub();
    await expect(adjustLocalStock(db, {
      userId: "user", tenantId: "tenant", branchId: "branch",
      variantId: "variant", deltaMilli: 0, unitCost: 1000,
      reason: "Koreksi stok", clientTxId: "tx-1",
    })).rejects.toThrow(/nonnol/);
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.query).not.toHaveBeenCalled();
  });

  it("rejects fractional Rupiah cost values before touching the database", async () => {
    const db = databaseStub();
    await expect(adjustLocalStock(db, {
      userId: "user", tenantId: "tenant", branchId: "branch",
      variantId: "variant", deltaMilli: 1000, unitCost: 1000.5,
      reason: "Koreksi stok", clientTxId: "tx-2",
    })).rejects.toThrow(/Harga modal/);
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.query).not.toHaveBeenCalled();
  });

  it("requires a meaningful reason before touching the database", async () => {
    const db = databaseStub();
    await expect(adjustLocalStock(db, {
      userId: "user", tenantId: "tenant", branchId: "branch",
      variantId: "variant", deltaMilli: -1000, unitCost: 1000,
      reason: "  ", clientTxId: "tx-3",
    })).rejects.toThrow(/Alasan penyesuaian/);
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.query).not.toHaveBeenCalled();
  });

  it("rejects stock-out adjustments that would make the warehouse balance negative", async () => {
    const db = databaseStub();
    const query = db.query as ReturnType<typeof vi.fn>;
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM profiles p")) return [{
        user_id: "user", tenant_id: "tenant", tenant_user_id: "membership",
        role_id: "owner", tenant_status: "active", user_status: "active",
        membership_status: "active", all_branches: 1, is_owner: 1,
      }];
      if (sql.includes("FROM branches")) return [{ id: "branch" }];
      if (sql.includes("FROM stock_movements")) return [];
      if (sql.includes("FROM warehouses w") && sql.includes("current_stock")) return [{
        warehouse_id: "warehouse", track_stock: 1, current_stock: 500,
      }];
      return [];
    });

    await expect(adjustLocalStock(db, {
      userId: "user", tenantId: "tenant", branchId: "branch",
      variantId: "variant", deltaMilli: -1000, unitCost: 1000,
      reason: "Stok rusak", clientTxId: "tx-negative",
    })).rejects.toThrow(/Stok tidak mencukupi/);
    expect(query.mock.calls.some(([sql]) => String(sql).includes("INSERT INTO stock_movements"))).toBe(false);
  });

  it("rejects reuse of an adjustment transaction ID with different stock data", async () => {
    const db = databaseStub();
    const query = db.query as ReturnType<typeof vi.fn>;
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM profiles p")) return [{
        user_id: "user", tenant_id: "tenant", tenant_user_id: "membership",
        role_id: "owner", tenant_status: "active", user_status: "active",
        membership_status: "active", all_branches: 1, is_owner: 1,
      }];
      if (sql.includes("FROM branches")) return [{ id: "branch" }];
      if (sql.includes("FROM stock_movements")) return [{
        id: "movement-1", branch_id: "branch", warehouse_id: "warehouse",
        variant_id: "variant", movement_type: "adjustment_in",
        quantity_milli: 1000, unit_cost: 1000, note: "Koreksi stok", created_by: "user",
      }];
      return [];
    });

    await expect(adjustLocalStock(db, {
      userId: "user", tenantId: "tenant", branchId: "branch",
      variantId: "variant", deltaMilli: 2000, unitCost: 1000,
      reason: "Koreksi stok", clientTxId: "tx-reused",
    })).rejects.toThrow(/ID transaksi penyesuaian sudah digunakan/);
  });
});
