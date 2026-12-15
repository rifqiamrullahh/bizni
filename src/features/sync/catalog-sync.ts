import type { TypedSupabaseClient } from "@/lib/supabase/client";
import { cachePosConfig, fetchPosConfig } from "@/features/pos/pos-config";
import { getMeta, setMeta, type CachedCustomer, type CachedPaymentMethod, type CachedStock, type CatalogItem, type BizniDB } from "./db";

const PAGE = 1000;

function normalise(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export interface CatalogSyncResult {
  products: number;
  customers: number;
  syncedAt: number;
}

/**
 * Full refresh of the data a POS device needs to keep selling offline:
 * catalogue + barcodes + prices (incl. branch overrides), branch stock
 * snapshot, customers and payment methods. Runs inside one Dexie
 * transaction so the cache is never half-updated.
 */
export async function syncCatalog(
  supabase: TypedSupabaseClient,
  db: BizniDB,
  tenantId: string,
  branchId: string,
): Promise<CatalogSyncResult> {
  const { data: warehouse, error: whError } = await supabase
    .from("warehouses")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("branch_id", branchId)
    .eq("is_default", true)
    .maybeSingle();
  if (whError) throw new Error(whError.message);

  const [config, catalog, branchPrices, stock, customers, methods] = await Promise.all([
    fetchPosConfig(supabase, tenantId, branchId),
    fetchAll((from, to) => supabase.from("v_pos_catalog").select("*").eq("tenant_id", tenantId).order("variant_id").range(from, to)),
    fetchAll((from, to) =>
      supabase.from("branch_products").select("variant_id, sell_price, is_available").eq("tenant_id", tenantId).eq("branch_id", branchId).range(from, to),
    ),
    warehouse
      ? fetchAll((from, to) =>
          supabase.from("stock_balances").select("warehouse_id, variant_id, quantity").eq("tenant_id", tenantId).eq("warehouse_id", warehouse.id).range(from, to),
        )
      : Promise.resolve([]),
    fetchAll((from, to) =>
      supabase
        .from("customers")
        .select("id, name, whatsapp, member_number, is_member")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .order("name")
        .range(from, to),
    ),
    supabase.from("payment_methods").select("id, type, name, sort_order").eq("tenant_id", tenantId).eq("is_active", true).order("sort_order"),
  ]);
  if (methods.error) throw new Error(methods.error.message);

  const prices = new Map(branchPrices.map((b) => [b.variant_id, b]));
  const now = Date.now();
  const items: CatalogItem[] = catalog
    .filter((c) => c.variant_id && prices.get(c.variant_id)?.is_available !== false)
    .map((c) => ({
      variantId: c.variant_id!,
      tenantId,
      branchId,
      productId: c.product_id!,
      productName: c.product_name ?? "",
      variantName: c.variant_name ?? "",
      sku: c.sku ?? "",
      searchText: normalise(`${c.product_name ?? ""} ${c.variant_name ?? ""} ${c.sku ?? ""} ${(c.barcodes ?? []).join(" ")}`),
      barcodes: c.barcodes ?? [],
      sellPrice: c.sell_price ?? 0,
      branchPrice: prices.get(c.variant_id!)?.sell_price ?? null,
      memberPrice: c.member_price,
      wholesalePrice: c.wholesale_price,
      wholesaleMinQty: c.wholesale_min_qty,
      trackStock: c.track_stock ?? true,
      allowDecimal: c.allow_decimal ?? false,
      unitName: c.unit_name,
      categoryId: c.category_id,
      categoryName: c.category_name,
      imagePath: c.image_path,
    }));
  const stockRows: CachedStock[] = stock.map((s) => ({
    key: `${s.warehouse_id}:${s.variant_id}`,
    tenantId,
    warehouseId: s.warehouse_id,
    variantId: s.variant_id,
    quantity: s.quantity,
    syncedAt: now,
  }));
  const customerRows: CachedCustomer[] = customers.map((c) => ({
    id: c.id,
    tenantId,
    name: c.name,
    whatsapp: c.whatsapp,
    memberNumber: c.member_number,
    isMember: c.is_member,
    searchText: normalise(`${c.name} ${c.whatsapp ?? ""} ${c.member_number ?? ""}`),
  }));
  const methodRows: CachedPaymentMethod[] = (methods.data ?? []).map((m) => ({ id: m.id, tenantId, type: m.type, name: m.name, sortOrder: m.sort_order }));

  await db.transaction("rw", [db.catalogByBranch, db.stock, db.customers, db.paymentMethods, db.meta], async () => {
    await db.catalogByBranch.where("[tenantId+branchId]").equals([tenantId, branchId]).delete();
    if (warehouse) await db.stock.where("tenantId").equals(tenantId).filter((s) => s.warehouseId === warehouse.id).delete();
    await db.customers.where("tenantId").equals(tenantId).delete();
    await db.paymentMethods.where("tenantId").equals(tenantId).delete();
    await db.catalogByBranch.bulkPut(items);
    await db.stock.bulkPut(stockRows);
    await db.customers.bulkPut(customerRows);
    await db.paymentMethods.bulkPut(methodRows);
    await setMeta(db, `lastCatalogSync:${tenantId}:${branchId}`, now);
    await setMeta(db, `warehouse:${tenantId}:${branchId}`, warehouse?.id ?? "");
    await cachePosConfig(db, tenantId, branchId, config);
  });

  return { products: items.length, customers: customerRows.length, syncedAt: now };
}

export async function lastCatalogSync(db: BizniDB, tenantId: string, branchId: string): Promise<number | null> {
  const value = await getMeta(db, `lastCatalogSync:${tenantId}:${branchId}`);
  return typeof value === "number" ? value : null;
}

export function searchCatalog(items: CatalogItem[], query: string, limit = 60): CatalogItem[] {
  const q = normalise(query.trim());
  if (!q) return items.slice(0, limit);
  const terms = q.split(/\s+/);
  return items.filter((i) => terms.every((t) => i.searchText.includes(t))).slice(0, limit);
}

export { normalise as normaliseSearch };
