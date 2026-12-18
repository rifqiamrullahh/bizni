import { randomUUID } from "node:crypto";
import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";

export interface LocalStocktakeItem {
  id: string;
  variantId: string;
  productName: string;
  variantName: string;
  sku: string;
  unitName: string | null;
  expectedQuantityMilli: number;
  countedQuantityMilli: number | null;
}
export interface LocalStocktake {
  id: string;
  status: "draft" | "completed" | "cancelled";
  warehouseId: string;
  createdAt: string;
  items: LocalStocktakeItem[];
}

async function loadStocktakeItems(database: SqliteMigrationAdapter, tenantId: string, stocktakeId: string): Promise<LocalStocktakeItem[]> {
  const rows = await database.query<{
    id: string; variant_id: string; product_name: string; variant_name: string;
    sku: string; unit_name: string | null; expected_quantity_milli: number;
    counted_quantity_milli: number | null;
  }>(`SELECT si.id, si.variant_id, p.name AS product_name, pv.name AS variant_name,
      pv.sku, u.name AS unit_name, si.expected_quantity_milli, si.counted_quantity_milli
    FROM stocktake_items si
    JOIN product_variants pv ON pv.tenant_id = si.tenant_id AND pv.id = si.variant_id
    JOIN products p ON p.tenant_id = pv.tenant_id AND p.id = pv.product_id
    LEFT JOIN units u ON u.tenant_id = p.tenant_id AND u.id = p.unit_id
    WHERE si.tenant_id = ? AND si.stocktake_id = ?
    ORDER BY p.name COLLATE NOCASE, pv.sku;`, [tenantId, stocktakeId]);
  return rows.map(row => ({
    id: row.id, variantId: row.variant_id, productName: row.product_name,
    variantName: row.variant_name, sku: row.sku, unitName: row.unit_name,
    expectedQuantityMilli: Number(row.expected_quantity_milli),
    countedQuantityMilli: row.counted_quantity_milli == null ? null : Number(row.counted_quantity_milli),
  }));
}

export async function createLocalStocktake(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; note?: string | null },
): Promise<LocalStocktake> {
  const note = (input.note ?? "").trim();
  if (note.length > 500) throw new Error("Catatan opname maksimal 500 karakter.");
  return database.transaction(async () => {
    await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "inventory.manage", branchId: input.branchId });
    const warehouses = await database.query<{ id: string }>(
      "SELECT id FROM warehouses WHERE tenant_id = ? AND branch_id = ? AND is_default = 1 AND status = 'active' LIMIT 1;",
      [input.tenantId, input.branchId]);
    const warehouseId = warehouses[0]?.id;
    if (!warehouseId) throw new Error("Gudang utama aktif tidak ditemukan.");
    const now = new Date().toISOString();
    const id = randomUUID();
    await database.query(
      "INSERT INTO stocktakes (id, tenant_id, branch_id, warehouse_id, status, note, created_by, created_at) VALUES (?, ?, ?, ?, 'draft', ?, ?, ?) RETURNING id;",
      [id, input.tenantId, input.branchId, warehouseId, note || null, input.userId, now]);
    const variants = await database.query<{ variant_id: string; quantity_milli: number }>(
      `SELECT pv.id AS variant_id, COALESCE(sb.quantity_milli, 0) AS quantity_milli
       FROM product_variants pv
       JOIN products p ON p.tenant_id = pv.tenant_id AND p.id = pv.product_id
       LEFT JOIN stock_balances sb ON sb.tenant_id = pv.tenant_id AND sb.warehouse_id = ? AND sb.variant_id = pv.id
       WHERE pv.tenant_id = ? AND pv.status = 'active' AND pv.deleted_at IS NULL
         AND p.status = 'active' AND p.deleted_at IS NULL AND p.track_stock = 1
       ORDER BY p.name COLLATE NOCASE, pv.sku;`, [warehouseId, input.tenantId]);
    for (const variant of variants) {
      await database.query(
        "INSERT INTO stocktake_items (id, tenant_id, stocktake_id, warehouse_id, variant_id, expected_quantity_milli, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id;",
        [randomUUID(), input.tenantId, id, warehouseId, variant.variant_id, Number(variant.quantity_milli), now, now]);
    }
    return { id, status: "draft", warehouseId, createdAt: now, items: await loadStocktakeItems(database, input.tenantId, id) };
  });
}

export async function getLocalStocktake(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; stocktakeId: string },
): Promise<LocalStocktake | null> {
  await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "inventory.view", branchId: input.branchId });
  const rows = await database.query<{ id: string; status: "draft" | "completed" | "cancelled"; warehouse_id: string; created_at: string }>(
    "SELECT id, status, warehouse_id, created_at FROM stocktakes WHERE tenant_id = ? AND branch_id = ? AND id = ? LIMIT 1;",
    [input.tenantId, input.branchId, input.stocktakeId]);
  const row = rows[0];
  if (!row) return null;
  return { id: row.id, status: row.status, warehouseId: row.warehouse_id, createdAt: row.created_at, items: await loadStocktakeItems(database, input.tenantId, row.id) };
}

export async function saveLocalStocktakeCounts(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; stocktakeId: string; counts: Array<{ itemId: string; countedQuantityMilli: number }> },
): Promise<{ saved: number }> {
  if (!Array.isArray(input.counts) || input.counts.length > 20000) throw new Error("Daftar hasil opname tidak valid.");
  const seen = new Set<string>();
  for (const count of input.counts) {
    if (!count.itemId || count.itemId.length > 64 || seen.has(count.itemId) ||
      !Number.isSafeInteger(count.countedQuantityMilli) || count.countedQuantityMilli < 0 || count.countedQuantityMilli > 1_000_000_000) {
      throw new Error("Jumlah fisik harus bilangan bulat nonnegatif dan setiap barang hanya boleh muncul sekali.");
    }
    seen.add(count.itemId);
  }
  return database.transaction(async () => {
    await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "inventory.manage", branchId: input.branchId });
    const session = await database.query<{ status: string }>("SELECT status FROM stocktakes WHERE tenant_id = ? AND branch_id = ? AND id = ? LIMIT 1;", [input.tenantId, input.branchId, input.stocktakeId]);
    if (session[0]?.status !== "draft") throw new Error("Opname tidak ditemukan atau sudah ditutup.");
    const now = new Date().toISOString();
    for (const count of input.counts) {
      const updated = await database.query(
        "UPDATE stocktake_items SET counted_quantity_milli = ?, updated_at = ? WHERE tenant_id = ? AND stocktake_id = ? AND id = ? RETURNING id;",
        [count.countedQuantityMilli, now, input.tenantId, input.stocktakeId, count.itemId]);
      if (!updated.length) throw new Error("Ada item opname yang tidak termasuk dalam sesi ini.");
    }
    return { saved: input.counts.length };
  });
}

export async function finalizeLocalStocktake(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; stocktakeId: string },
): Promise<{ completed: true; movements: number; duplicate: boolean }> {
  return database.transaction(async () => {
    await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "inventory.manage", branchId: input.branchId });
    const sessions = await database.query<{ status: string; warehouse_id: string }>(
      "SELECT status, warehouse_id FROM stocktakes WHERE tenant_id = ? AND branch_id = ? AND id = ? LIMIT 1;",
      [input.tenantId, input.branchId, input.stocktakeId]);
    const session = sessions[0];
    if (!session) throw new Error("Sesi opname tidak ditemukan.");
    if (session.status === "completed") return { completed: true, movements: 0, duplicate: true };
    if (session.status !== "draft") throw new Error("Sesi opname tidak dapat diselesaikan.");
    const items = await database.query<{
      id: string; variant_id: string; expected_quantity_milli: number;
      counted_quantity_milli: number | null; current_quantity_milli: number;
    }>(
      `SELECT si.id, si.variant_id, si.expected_quantity_milli, si.counted_quantity_milli,
         COALESCE(sb.quantity_milli, 0) AS current_quantity_milli
       FROM stocktake_items si LEFT JOIN stock_balances sb
         ON sb.tenant_id = si.tenant_id AND sb.warehouse_id = si.warehouse_id AND sb.variant_id = si.variant_id
       WHERE si.tenant_id = ? AND si.stocktake_id = ? ORDER BY si.id;`,
      [input.tenantId, input.stocktakeId]);
    if (!items.length) throw new Error("Sesi opname tidak memiliki barang untuk dihitung.");
    if (items.some(item => item.counted_quantity_milli == null)) throw new Error("Isi jumlah fisik seluruh barang sebelum menyelesaikan opname.");
    if (items.some(item => Number(item.current_quantity_milli) !== Number(item.expected_quantity_milli))) {
      throw new Error("Stok berubah sejak sesi opname dibuat. Batalkan sesi ini dan buat opname baru agar hasil hitung tidak menimpa transaksi terbaru.");
    }
    const now = new Date().toISOString();
    let movements = 0;
    for (const item of items) {
      const delta = Number(item.counted_quantity_milli) - Number(item.expected_quantity_milli);
      if (delta === 0) continue;
      await database.query(
        `INSERT INTO stock_movements (
          id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
          quantity_milli, reference_type, reference_id, note, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, 'opname', ?, 'stocktake', ?, 'Penyesuaian hasil stok opname', ?, ?) RETURNING id;`,
        [randomUUID(), input.tenantId, input.branchId, session.warehouse_id, item.variant_id, delta, input.stocktakeId, input.userId, now]);
      movements += 1;
    }
    await database.query("UPDATE stocktakes SET status = 'completed', completed_at = ? WHERE tenant_id = ? AND id = ? AND status = 'draft' RETURNING id;", [now, input.tenantId, input.stocktakeId]);
    return { completed: true, movements, duplicate: false };
  });
}


export interface LocalStocktakeSummary {
  id: string;
  status: "draft" | "completed" | "cancelled";
  createdAt: string;
  itemCount: number;
  countedItems: number;
}

export async function listLocalStocktakes(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; limit?: number },
): Promise<LocalStocktakeSummary[]> {
  await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "inventory.view", branchId: input.branchId });
  const limit = input.limit ?? 30;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error("Batas daftar opname tidak valid.");
  const rows = await database.query<{
    id: string; status: "draft" | "completed" | "cancelled"; created_at: string;
    item_count: number; counted_items: number;
  }>(
    `SELECT s.id, s.status, s.created_at, COUNT(si.id) AS item_count,
       SUM(CASE WHEN si.counted_quantity_milli IS NOT NULL THEN 1 ELSE 0 END) AS counted_items
     FROM stocktakes s LEFT JOIN stocktake_items si
       ON si.tenant_id = s.tenant_id AND si.stocktake_id = s.id
     WHERE s.tenant_id = ? AND s.branch_id = ?
     GROUP BY s.id ORDER BY s.created_at DESC LIMIT ?;`,
    [input.tenantId, input.branchId, limit]);
  return rows.map(row => ({
    id: row.id, status: row.status, createdAt: row.created_at,
    itemCount: Number(row.item_count), countedItems: Number(row.counted_items),
  }));
}

export async function cancelLocalStocktake(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; stocktakeId: string },
): Promise<{ cancelled: true; duplicate: boolean }> {
  return database.transaction(async () => {
    await assertLocalAuthorization(database, { userId: input.userId, tenantId: input.tenantId, permission: "inventory.manage", branchId: input.branchId });
    const rows = await database.query<{ status: string }>(
      "SELECT status FROM stocktakes WHERE tenant_id = ? AND branch_id = ? AND id = ? LIMIT 1;",
      [input.tenantId, input.branchId, input.stocktakeId]);
    if (!rows[0]) throw new Error("Sesi opname tidak ditemukan.");
    if (rows[0].status === "cancelled") return { cancelled: true, duplicate: true };
    if (rows[0].status !== "draft") throw new Error("Opname yang sudah selesai tidak dapat dibatalkan.");
    await database.query(
      "UPDATE stocktakes SET status = 'cancelled' WHERE tenant_id = ? AND branch_id = ? AND id = ? AND status = 'draft' RETURNING id;",
      [input.tenantId, input.branchId, input.stocktakeId]);
    return { cancelled: true, duplicate: false };
  });
}
