-- Bizni SQLite — 0004 sales returns and void safeguards
-- Return items update returned quantities and optionally restock through the
-- immutable stock movement ledger. Callers must wrap header + items in one
-- SQLite transaction; this migration does not implement refund settlement.

CREATE TABLE sale_returns (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  return_number TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  refund_amount INTEGER NOT NULL CHECK (refund_amount >= 0),
  refund_method_id TEXT,
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  restock INTEGER NOT NULL DEFAULT 1 CHECK (restock IN (0, 1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, return_number),
  FOREIGN KEY (tenant_id, sale_id) REFERENCES sales(tenant_id, id),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
  FOREIGN KEY (tenant_id, warehouse_id) REFERENCES warehouses(tenant_id, id),
  FOREIGN KEY (tenant_id, refund_method_id) REFERENCES payment_methods(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_sale_returns_sale ON sale_returns(tenant_id, sale_id, created_at);

CREATE TABLE sale_return_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sale_return_id TEXT NOT NULL,
  sale_item_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK (quantity_milli > 0),
  refund_amount INTEGER NOT NULL CHECK (refund_amount >= 0),
  FOREIGN KEY (tenant_id, sale_return_id) REFERENCES sale_returns(tenant_id, id),
  FOREIGN KEY (tenant_id, sale_item_id) REFERENCES sale_items(tenant_id, id),
  FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants(tenant_id, id)
) STRICT;
CREATE INDEX idx_sale_return_items_return ON sale_return_items(sale_return_id);
CREATE INDEX idx_sale_return_items_sale_item ON sale_return_items(sale_item_id);

CREATE TRIGGER trg_sale_returns_validate
BEFORE INSERT ON sale_returns
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM sales s
    JOIN warehouses w ON w.tenant_id = NEW.tenant_id AND w.id = NEW.warehouse_id
    WHERE s.tenant_id = NEW.tenant_id
      AND s.id = NEW.sale_id
      AND s.status IN ('completed', 'partially_returned')
      AND w.branch_id = NEW.branch_id
  ) THEN RAISE(ABORT, 'Retur harus merujuk penjualan aktif dan gudang pada cabang retur') END;
END;

CREATE TRIGGER trg_sale_returns_immutable_update
BEFORE UPDATE ON sale_returns
BEGIN
  SELECT RAISE(ABORT, 'Header retur bersifat append-only');
END;
CREATE TRIGGER trg_sale_returns_immutable_delete
BEFORE DELETE ON sale_returns
BEGIN
  SELECT RAISE(ABORT, 'Retur tidak dapat dihapus');
END;

CREATE TRIGGER trg_sale_return_items_validate
BEFORE INSERT ON sale_return_items
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1
    FROM sale_returns r
    JOIN sale_items si
      ON si.tenant_id = r.tenant_id
     AND si.sale_id = r.sale_id
     AND si.id = NEW.sale_item_id
     AND si.variant_id = NEW.variant_id
    WHERE r.tenant_id = NEW.tenant_id
      AND r.id = NEW.sale_return_id
      AND r.restock IN (0, 1)
      AND si.returned_quantity_milli + NEW.quantity_milli <= si.quantity_milli
  ) THEN RAISE(ABORT, 'Item retur tidak sesuai penjualan atau jumlah retur melebihi jumlah terjual') END;
END;

CREATE TRIGGER trg_sale_return_items_apply
AFTER INSERT ON sale_return_items
BEGIN
  UPDATE sale_items
  SET returned_quantity_milli = returned_quantity_milli + NEW.quantity_milli
  WHERE tenant_id = NEW.tenant_id AND id = NEW.sale_item_id;

  INSERT INTO stock_movements (
    id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
    quantity_milli, unit_cost, reference_type, reference_id, note, created_by, created_at
  )
  SELECT
    'return-' || NEW.id, r.tenant_id, r.branch_id, r.warehouse_id, NEW.variant_id,
    'sale_return', NEW.quantity_milli, si.unit_cost, 'sale_return', r.id,
    'Retur penjualan ' || r.return_number, r.created_by, r.created_at
  FROM sale_returns r
  JOIN sale_items si ON si.tenant_id = NEW.tenant_id AND si.id = NEW.sale_item_id
  WHERE r.tenant_id = NEW.tenant_id
    AND r.id = NEW.sale_return_id
    AND r.restock = 1;

  UPDATE sales
  SET status = CASE
    WHEN NOT EXISTS (
      SELECT 1 FROM sale_items si
      WHERE si.tenant_id = NEW.tenant_id AND si.sale_id = sales.id
        AND si.returned_quantity_milli < si.quantity_milli
    ) THEN 'returned'
    ELSE 'partially_returned'
  END
  WHERE tenant_id = NEW.tenant_id
    AND id = (SELECT sale_id FROM sale_returns WHERE id = NEW.sale_return_id);
END;

CREATE TRIGGER trg_sale_return_items_immutable_update
BEFORE UPDATE ON sale_return_items
BEGIN
  SELECT RAISE(ABORT, 'Detail retur bersifat append-only');
END;
CREATE TRIGGER trg_sale_return_items_immutable_delete
BEFORE DELETE ON sale_return_items
BEGIN
  SELECT RAISE(ABORT, 'Detail retur tidak dapat dihapus');
END;

CREATE TRIGGER trg_sales_void_guard
BEFORE UPDATE OF status ON sales
WHEN NEW.status = 'voided' AND OLD.status <> 'voided'
BEGIN
  SELECT CASE WHEN OLD.status <> 'completed'
    THEN RAISE(ABORT, 'Hanya penjualan selesai tanpa retur yang dapat dibatalkan') END;
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM sale_returns r WHERE r.tenant_id = OLD.tenant_id AND r.sale_id = OLD.id
  ) THEN RAISE(ABORT, 'Penjualan yang memiliki retur tidak dapat dibatalkan') END;
  SELECT CASE WHEN NEW.voided_at IS NULL OR NEW.voided_by IS NULL
    OR NEW.void_reason IS NULL OR length(trim(NEW.void_reason)) = 0
    THEN RAISE(ABORT, 'Pembatalan wajib mencatat waktu, pengguna, dan alasan') END;
END;

CREATE TRIGGER trg_sales_void_stock
AFTER UPDATE OF status ON sales
WHEN NEW.status = 'voided' AND OLD.status <> 'voided'
BEGIN
  INSERT INTO stock_movements (
    id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
    quantity_milli, unit_cost, reference_type, reference_id, note, created_by, created_at
  )
  SELECT
    'void-' || si.id, NEW.tenant_id, NEW.branch_id, NEW.warehouse_id, si.variant_id,
    'sale_void', si.quantity_milli, si.unit_cost, 'sale_void', NEW.id,
    'Pembatalan penjualan ' || NEW.invoice_number, NEW.voided_by, NEW.voided_at
  FROM sale_items si
  WHERE si.tenant_id = NEW.tenant_id AND si.sale_id = NEW.id;
END;

CREATE TRIGGER trg_sales_void_metadata
BEFORE UPDATE OF voided_at, voided_by, void_reason ON sales
WHEN OLD.status = 'voided'
BEGIN
  SELECT RAISE(ABORT, 'Metadata pembatalan tidak dapat diubah');
END;

CREATE TRIGGER trg_stock_movements_immutable_update
BEFORE UPDATE ON stock_movements
WHEN
  NEW.id IS NOT OLD.id
  OR NEW.tenant_id IS NOT OLD.tenant_id
  OR NEW.branch_id IS NOT OLD.branch_id
  OR NEW.warehouse_id IS NOT OLD.warehouse_id
  OR NEW.variant_id IS NOT OLD.variant_id
  OR NEW.movement_type IS NOT OLD.movement_type
  OR NEW.quantity_milli IS NOT OLD.quantity_milli
  OR NEW.unit_cost IS NOT OLD.unit_cost
  OR NEW.reference_type IS NOT OLD.reference_type
  OR NEW.reference_id IS NOT OLD.reference_id
  OR NEW.note IS NOT OLD.note
  OR NEW.created_by IS NOT OLD.created_by
  OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'Ledger stok bersifat append-only; hanya saldo proyeksi yang boleh diperbarui');
END;
CREATE TRIGGER trg_stock_movements_immutable_delete
BEFORE DELETE ON stock_movements
BEGIN
  SELECT RAISE(ABORT, 'Ledger stok bersifat append-only');
END;

CREATE TRIGGER trg_sales_void_status_irreversible
BEFORE UPDATE OF status ON sales
WHEN OLD.status = 'voided' AND NEW.status <> 'voided'
BEGIN
  SELECT RAISE(ABORT, 'Status pembatalan penjualan tidak dapat dibatalkan');
END;
