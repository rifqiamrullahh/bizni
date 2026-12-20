import { randomUUID } from "node:crypto";
import type { SqliteMigrationAdapter } from "./migrations";
import { assertLocalAuthorization } from "./authorization";

export interface LocalInventoryRow {
  variantId: string;
  productId: string;
  productName: string;
  variantName: string;
  sku: string;
  barcode: string | null;
  unitName: string | null;
  costPrice: number;
  sellPrice: number;
  quantityMilli: number;
  minStockMilli: number;
  trackStock: boolean;
}

export interface LocalInventoryMovement {
  id: string;
  variantId: string;
  productName: string;
  sku: string;
  movementType: string;
  quantityMilli: number;
  balanceAfterMilli: number | null;
  note: string | null;
  createdAt: string;
}

export async function listLocalInventory(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; search?: string },
): Promise<LocalInventoryRow[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId,
    permission: "inventory.view", branchId: input.branchId,
  });
  const term = (input.search ?? "").trim().slice(0, 100);
  const rows = await database.query<{
    variant_id: string; product_id: string; product_name: string; variant_name: string;
    sku: string; barcode: string | null; unit_name: string | null;
    cost_price: number; sell_price: number; quantity_milli: number | null;
    min_stock_milli: number; track_stock: number;
  }>(
    `SELECT pv.id AS variant_id, p.id AS product_id, p.name AS product_name,
       pv.name AS variant_name, pv.sku,
       (SELECT pb.barcode FROM product_barcodes pb
        WHERE pb.tenant_id = pv.tenant_id AND pb.variant_id = pv.id
        ORDER BY pb.is_primary DESC LIMIT 1) AS barcode,
       u.name AS unit_name, pv.cost_price, pv.sell_price,
       sb.quantity_milli, pv.min_stock_milli, p.track_stock
     FROM product_variants pv
     JOIN products p ON p.tenant_id = pv.tenant_id AND p.id = pv.product_id
     LEFT JOIN units u ON u.tenant_id = p.tenant_id AND u.id = p.unit_id
     JOIN warehouses w ON w.tenant_id = pv.tenant_id
       AND w.branch_id = ? AND w.is_default = 1 AND w.status = 'active'
     LEFT JOIN stock_balances sb ON sb.tenant_id = pv.tenant_id
       AND sb.warehouse_id = w.id AND sb.variant_id = pv.id
     WHERE pv.tenant_id = ? AND pv.deleted_at IS NULL AND pv.status = 'active'
       AND p.deleted_at IS NULL AND p.status = 'active'
       AND (? = '' OR p.name LIKE '%' || ? || '%' OR pv.sku LIKE '%' || ? || '%'
         OR EXISTS (SELECT 1 FROM product_barcodes pb
           WHERE pb.tenant_id = pv.tenant_id AND pb.variant_id = pv.id
             AND pb.barcode LIKE '%' || ? || '%'))
     ORDER BY p.name COLLATE NOCASE, pv.is_default DESC, pv.sku
     LIMIT 1000;`,
    [input.branchId, input.tenantId, term, term, term, term],
  );
  return rows.map((row) => ({
    variantId: row.variant_id, productId: row.product_id,
    productName: row.product_name, variantName: row.variant_name, sku: row.sku,
    barcode: row.barcode, unitName: row.unit_name,
    costPrice: Number(row.cost_price), sellPrice: Number(row.sell_price),
    quantityMilli: Number(row.quantity_milli ?? 0),
    minStockMilli: Number(row.min_stock_milli), trackStock: row.track_stock === 1,
  }));
}

export async function listLocalInventoryMovements(
  database: SqliteMigrationAdapter,
  input: { userId: string; tenantId: string; branchId: string; limit?: number },
): Promise<LocalInventoryMovement[]> {
  await assertLocalAuthorization(database, {
    userId: input.userId, tenantId: input.tenantId,
    permission: "inventory.view", branchId: input.branchId,
  });
  const limit = input.limit ?? 100;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) {
    throw new Error("Batas riwayat stok tidak valid.");
  }
  const rows = await database.query<{
    id: string; variant_id: string; product_name: string; sku: string;
    movement_type: string; quantity_milli: number; balance_after_milli: number | null;
    note: string | null; created_at: string;
  }>(
    `SELECT sm.id, sm.variant_id, p.name AS product_name, pv.sku,
       sm.movement_type, sm.quantity_milli, sm.balance_after_milli,
       sm.note, sm.created_at
     FROM stock_movements sm
     JOIN product_variants pv ON pv.tenant_id = sm.tenant_id AND pv.id = sm.variant_id
     JOIN products p ON p.tenant_id = pv.tenant_id AND p.id = pv.product_id
     WHERE sm.tenant_id = ? AND sm.branch_id = ?
     ORDER BY sm.created_at DESC, sm.id DESC LIMIT ?;`,
    [input.tenantId, input.branchId, limit],
  );
  return rows.map((row) => ({
    id: row.id, variantId: row.variant_id, productName: row.product_name,
    sku: row.sku, movementType: row.movement_type,
    quantityMilli: Number(row.quantity_milli),
    balanceAfterMilli: row.balance_after_milli == null ? null : Number(row.balance_after_milli),
    note: row.note, createdAt: row.created_at,
  }));
}

export async function adjustLocalStock(
  database: SqliteMigrationAdapter,
  input: {
    userId: string; tenantId: string; branchId: string;
    variantId: string; deltaMilli: number; unitCost: number;
    reason: string; clientTxId: string;
  },
): Promise<{ id: string; duplicate: boolean; quantityMilli: number }> {
  if (!Number.isSafeInteger(input.deltaMilli) || input.deltaMilli === 0 ||
      Math.abs(input.deltaMilli) > 1_000_000_000) {
    throw new Error("Perubahan stok harus berupa kuantitas nonnol yang valid.");
  }
  if (!Number.isSafeInteger(input.unitCost) || input.unitCost < 0 ||
      input.unitCost > 1_000_000_000_000) {
    throw new Error("Harga modal harus berupa Rupiah bulat nonnegatif.");
  }
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 500) {
    throw new Error("Alasan penyesuaian harus 3–500 karakter.");
  }
  if (!input.clientTxId || input.clientTxId.length > 64 ||
      !input.variantId || input.variantId.length > 64) {
    throw new Error("Identitas penyesuaian stok tidak valid.");
  }

  return database.transaction(async () => {
    await assertLocalAuthorization(database, {
      userId: input.userId, tenantId: input.tenantId,
      permission: "inventory.manage", branchId: input.branchId,
    });
    const duplicate = await database.query<{
      id: string; branch_id: string; warehouse_id: string; variant_id: string;
      movement_type: string; quantity_milli: number; unit_cost: number;
      note: string | null; created_by: string;
    }>(
      `SELECT id, branch_id, warehouse_id, variant_id, movement_type,
         quantity_milli, unit_cost, note, created_by
       FROM stock_movements
       WHERE tenant_id = ? AND reference_type = 'manual_adjustment'
         AND reference_id = ? LIMIT 1;`,
      [input.tenantId, input.clientTxId],
    );
    if (duplicate[0]) {
      const existing = duplicate[0];
      const expectedMovementType = input.deltaMilli > 0 ? "adjustment_in" : "adjustment_out";
      if (existing.branch_id !== input.branchId || existing.variant_id !== input.variantId ||
          Number(existing.quantity_milli) !== input.deltaMilli ||
          Number(existing.unit_cost) !== input.unitCost ||
          existing.movement_type !== expectedMovementType ||
          existing.note !== reason || existing.created_by !== input.userId) {
        throw new Error("ID transaksi penyesuaian sudah digunakan untuk data yang berbeda.");
      }
      const current = await database.query<{ quantity_milli: number }>(
        `SELECT COALESCE(sb.quantity_milli, 0) AS quantity_milli
         FROM warehouses w LEFT JOIN stock_balances sb
           ON sb.tenant_id = w.tenant_id AND sb.warehouse_id = w.id
         WHERE w.tenant_id = ? AND w.branch_id = ? AND w.is_default = 1
           AND sb.variant_id = ? LIMIT 1;`,
        [input.tenantId, input.branchId, input.variantId],
      );
      return { id: duplicate[0].id, duplicate: true, quantityMilli: Number(current[0]?.quantity_milli ?? 0) };
    }

    const locations = await database.query<{ warehouse_id: string; track_stock: number; current_stock: number }>(
      `SELECT w.id AS warehouse_id, p.track_stock,
         COALESCE(sb.quantity_milli, 0) AS current_stock
       FROM warehouses w
       JOIN product_variants pv ON pv.tenant_id = w.tenant_id
         AND pv.id = ? AND pv.deleted_at IS NULL AND pv.status = 'active'
       JOIN products p ON p.tenant_id = pv.tenant_id
         AND p.id = pv.product_id AND p.deleted_at IS NULL AND p.status = 'active'
       LEFT JOIN stock_balances sb ON sb.tenant_id = w.tenant_id
         AND sb.warehouse_id = w.id AND sb.variant_id = pv.id
       WHERE w.tenant_id = ? AND w.branch_id = ? AND w.is_default = 1
         AND w.status = 'active' LIMIT 1;`,
      [input.variantId, input.tenantId, input.branchId],
    );
    const location = locations[0];
    if (!location) throw new Error("Varian atau gudang utama tidak ditemukan.");
    if (location.track_stock !== 1) throw new Error("Produk ini tidak menggunakan pelacakan stok.");
    const nextQuantity = Number(location.current_stock) + input.deltaMilli;
    if (!Number.isSafeInteger(nextQuantity)) {
      throw new Error("Saldo stok melewati batas angka yang aman.");
    }
    if (nextQuantity < 0) {
      throw new Error("Stok tidak mencukupi untuk penyesuaian keluar. Periksa saldo gudang terlebih dahulu.");
    }

    const id = randomUUID();
    const createdAt = new Date().toISOString();
    await database.query(
      `INSERT INTO stock_movements (
        id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
        quantity_milli, unit_cost, reference_type, reference_id, note,
        created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual_adjustment', ?, ?, ?, ?)
      RETURNING id;`,
      [
        id, input.tenantId, input.branchId, location.warehouse_id, input.variantId,
        input.deltaMilli > 0 ? "adjustment_in" : "adjustment_out",
        input.deltaMilli, input.unitCost, input.clientTxId, reason,
        input.userId, createdAt,
      ],
    );
    return { id, duplicate: false, quantityMilli: nextQuantity };
  });
}
