-- Bizni SQLite — 0017 immutable stock movement ledger
-- The stock balance is a projection of this append-only ledger. The only
-- permitted UPDATE is the trigger's one-time balance_after_milli assignment.
CREATE TRIGGER IF NOT EXISTS trg_stock_movements_ledger_guard_update_v17
BEFORE UPDATE ON stock_movements
WHEN NOT (
  OLD.balance_after_milli IS NULL
  AND NEW.balance_after_milli IS NOT NULL
  AND NEW.id IS OLD.id
  AND NEW.tenant_id IS OLD.tenant_id
  AND NEW.branch_id IS OLD.branch_id
  AND NEW.warehouse_id IS OLD.warehouse_id
  AND NEW.variant_id IS OLD.variant_id
  AND NEW.movement_type IS OLD.movement_type
  AND NEW.quantity_milli IS OLD.quantity_milli
  AND NEW.unit_cost IS OLD.unit_cost
  AND NEW.reference_type IS OLD.reference_type
  AND NEW.reference_id IS OLD.reference_id
  AND NEW.note IS OLD.note
  AND NEW.created_by IS OLD.created_by
  AND NEW.created_at IS OLD.created_at
)
BEGIN
  SELECT RAISE(ABORT, 'Buku mutasi stok bersifat append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_stock_movements_ledger_guard_delete_v17
BEFORE DELETE ON stock_movements
BEGIN
  SELECT RAISE(ABORT, 'Buku mutasi stok bersifat append-only');
END;
