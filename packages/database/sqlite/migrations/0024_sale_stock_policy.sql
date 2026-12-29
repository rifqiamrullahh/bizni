-- Only sales with an explicit store opt-in can take stock below zero.
DROP TRIGGER trg_stock_movements_prevent_negative_balance_v18;
CREATE TRIGGER trg_stock_movements_prevent_negative_balance_v24
BEFORE INSERT ON stock_movements
WHEN NEW.quantity_milli < 0
  AND NOT (
    NEW.movement_type = 'sale' AND NEW.reference_type IS 'sale'
    AND EXISTS (
      SELECT 1 FROM store_settings
      WHERE tenant_id = NEW.tenant_id AND allow_negative_stock = 1
    )
  )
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
