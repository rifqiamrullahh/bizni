-- Bizni SQLite — 0018 prevent negative warehouse stock
-- Enforce the stock floor at the ledger boundary, not only in UI/service
-- validation. This covers sales, transfers, adjustments, returns and future
-- movement writers, including callers that accidentally skip preflight checks.
CREATE TRIGGER trg_stock_movements_prevent_negative_balance_v18
BEFORE INSERT ON stock_movements
WHEN NEW.quantity_milli < 0
BEGIN
  SELECT CASE WHEN
    COALESCE((
      SELECT quantity_milli
      FROM stock_balances
      WHERE tenant_id = NEW.tenant_id
        AND warehouse_id = NEW.warehouse_id
        AND variant_id = NEW.variant_id
    ), 0) + NEW.quantity_milli < 0
  THEN RAISE(ABORT, 'Stok gudang tidak boleh menjadi negatif') END;
END;
