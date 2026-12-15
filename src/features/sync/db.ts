import Dexie, { type EntityTable, type Table } from "dexie";
import type { CheckoutRequestInput, CheckoutResult } from "@/features/sales/schemas";

export interface CatalogItem {
  variantId: string;
  tenantId: string;
  branchId: string;
  productId: string;
  productName: string;
  variantName: string;
  sku: string;
  searchText: string;
  barcodes: string[];
  sellPrice: number;
  branchPrice: number | null;
  memberPrice: number | null;
  wholesalePrice: number | null;
  wholesaleMinQty: number | null;
  trackStock: boolean;
  allowDecimal: boolean;
  unitName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  imagePath: string | null;
}

export interface CachedStock {
  key: string; // `${warehouseId}:${variantId}`
  tenantId: string;
  branchId: string;
  warehouseId: string;
  variantId: string;
  quantity: number; // last known SERVER balance (not global truth while offline)
  syncedAt: number;
}

export interface CachedCustomer {
  id: string;
  tenantId: string;
  name: string;
  whatsapp: string | null;
  memberNumber: string | null;
  isMember: boolean;
  searchText: string;
}

export interface CachedPaymentMethod {
  id: string;
  tenantId: string;
  type: "cash" | "transfer" | "qris" | "ewallet" | "card" | "credit";
  name: string;
  sortOrder: number;
}

export type OutboxStatus = "pending" | "syncing" | "synced" | "failed";

export interface OutboxEntry {
  id: string; // = clientTxId (idempotency key)
  tenantId: string;
  kind: "sale";
  payload: CheckoutRequestInput;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: number;
  lastError: string | null;
  createdAt: number;
  syncedAt: number | null;
  syncStartedAt: number | null;
  result: CheckoutResult | null;
  /** Display copy for offline receipts / queue UI */
  summary: { grandTotal: number; itemCount: number; tempNumber: string };
}

export interface HeldCart {
  id: string;
  tenantId: string;
  branchId: string;
  label: string;
  createdAt: number;
  cart: unknown; // serialised PosCart, validated on restore
}

export interface MetaEntry {
  key: string;
  value: string | number;
}

export class BizniDB extends Dexie {
  catalog!: Table<CatalogItem, [string, string, string]>;
  stock!: EntityTable<CachedStock, "key">;
  customers!: EntityTable<CachedCustomer, "id">;
  paymentMethods!: EntityTable<CachedPaymentMethod, "id">;
  outbox!: EntityTable<OutboxEntry, "id">;
  heldCarts!: EntityTable<HeldCart, "id">;
  meta!: EntityTable<MetaEntry, "key">;

  constructor(name = "kasirpro") {
    super(name);
    this.version(1).stores({
      catalog: "variantId, tenantId, *barcodes, sku, productName",
      stock: "key, tenantId, [warehouseId+variantId]",
      customers: "id, tenantId, whatsapp, memberNumber",
      paymentMethods: "id, tenantId",
      outbox: "id, tenantId, status, nextAttemptAt, createdAt",
      heldCarts: "id, [tenantId+branchId], createdAt",
      meta: "key",
    });
    this.version(2).stores({
      catalog: "[tenantId+branchId+variantId], [tenantId+branchId], tenantId, *barcodes, sku, productName",
      stock: "key, tenantId, branchId, [tenantId+branchId], [warehouseId+variantId]",
      customers: "id, tenantId, whatsapp, memberNumber",
      paymentMethods: "id, tenantId",
      outbox: "id, tenantId, status, nextAttemptAt, createdAt",
      heldCarts: "id, [tenantId+branchId], createdAt",
      meta: "key",
    }).upgrade(async (tx) => {
      // Old catalog rows had no branch scope. Discard them and require a fresh sync.
      await tx.table("catalog").clear();
      await tx.table("stock").clear();
    });
    this.version(3).stores({
      catalog: "[tenantId+branchId+variantId], [tenantId+branchId], tenantId, *barcodes, sku, productName",
      stock: "key, tenantId, branchId, [tenantId+branchId], [warehouseId+variantId]",
      customers: "id, tenantId, whatsapp, memberNumber",
      paymentMethods: "id, tenantId",
      outbox: "id, tenantId, status, nextAttemptAt, createdAt",
      heldCarts: "id, [tenantId+branchId], createdAt",
      meta: "key",
    }).upgrade(async (tx) => {
      await tx.table("outbox").toCollection().modify((entry: OutboxEntry) => {
        entry.syncStartedAt = null;
        if (entry.status === "syncing") entry.status = "pending";
      });
    });
  }
}

let instance: BizniDB | null = null;
export function getLocalDb(): BizniDB {
  instance ??= new BizniDB();
  return instance;
}

export async function getMeta(db: BizniDB, key: string): Promise<string | number | undefined> {
  return (await db.meta.get(key))?.value;
}

export async function setMeta(db: BizniDB, key: string, value: string | number): Promise<void> {
  await db.meta.put({ key, value });
}

/** Stable per-device id used for sync bookkeeping and temp invoice numbers. */
export async function getDeviceId(db: BizniDB): Promise<string> {
  const existing = await getMeta(db, "deviceId");
  if (typeof existing === "string") return existing;
  const id = `dev-${crypto.randomUUID()}`;
  await setMeta(db, "deviceId", id);
  return id;
}

/** Wipes all local business data (logout / tenant switch). */
export async function clearLocalData(db: BizniDB, options: { keepOutbox: boolean }): Promise<void> {
  await db.transaction("rw", [db.catalog, db.stock, db.customers, db.paymentMethods, db.meta, db.outbox, db.heldCarts], async () => {
    await Promise.all([db.catalog.clear(), db.stock.clear(), db.customers.clear(), db.paymentMethods.clear(), db.heldCarts.clear()]);
    if (!options.keepOutbox) await db.outbox.clear();
    await db.meta.where("key").notEqual("deviceId").delete();
  });
}
