import { describe, expect, it, vi } from "vitest";
import { createLocalStockTransfer, receiveLocalStockTransfer } from "./stock-transfer";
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
