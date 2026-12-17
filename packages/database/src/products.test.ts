import { describe, expect, it, vi } from "vitest";
import { saveLocalProduct } from "./products";
import type { SqliteMigrationAdapter } from "./migrations";

function databaseStub(): SqliteMigrationAdapter {
  return {
    exec: vi.fn(async () => undefined),
    query: vi.fn(async () => []),
    transaction: vi.fn(async (work) => work()),
  };
}

describe("local product validation", () => {
  it("rejects products without a variant before touching the database", async () => {
    const db = databaseStub();
    await expect(saveLocalProduct(db, {
      userId: "user", tenantId: "tenant", branchId: "branch",
      product: { name: "Kopi", variants: [] },
    })).rejects.toThrow(/1–200 varian/);
    expect(db.query).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("rejects duplicate SKU values case-insensitively", async () => {
    const db = databaseStub();
    await expect(saveLocalProduct(db, {
      userId: "user", tenantId: "tenant", branchId: "branch",
      product: {
        name: "Kopi",
        variants: [
          { sku: "KOPI-01", costPrice: 1000, sellPrice: 2000 },
          { sku: "kopi-01", costPrice: 1000, sellPrice: 2000 },
        ],
      },
    })).rejects.toThrow(/SKU tidak boleh duplikat/);
    expect(db.query).not.toHaveBeenCalled();
  });

  it("requires wholesale price and minimum quantity together", async () => {
    const db = databaseStub();
    await expect(saveLocalProduct(db, {
      userId: "user", tenantId: "tenant", branchId: "branch",
      product: { name: "Kopi", variants: [{ sku: "KOPI-01", costPrice: 1000, sellPrice: 2000, wholesalePrice: 1500 }] },
    })).rejects.toThrow(/Harga grosir dan minimal kuantitas/);
  });
});
