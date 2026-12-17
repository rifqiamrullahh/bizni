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
    })).rejects.toThrow(/nonzol/);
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
});
