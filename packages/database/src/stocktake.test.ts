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
