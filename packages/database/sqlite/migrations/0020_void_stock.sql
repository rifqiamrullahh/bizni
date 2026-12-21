-- Reverse only stock that actually left the warehouse, including mixed service sales.
DROP TRIGGER trg_sales_void_stock;
CREATE TRIGGER trg_sales_void_stock
AFTER UPDATE OF status ON sales
WHEN NEW.status = 'voided' AND OLD.status <> 'voided'
BEGIN
  INSERT INTO stock_movements (
    id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
    quantity_milli, unit_cost, reference_type, reference_id, note, created_by, created_at
  )
  SELECT 'void-' || m.id, m.tenant_id, m.branch_id, m.warehouse_id, m.variant_id,
    'sale_void', -m.quantity_milli, m.unit_cost, 'sale_void', NEW.id,
    'Pembatalan penjualan ' || NEW.invoice_number, NEW.voided_by, NEW.voided_at
  FROM stock_movements m
  WHERE m.tenant_id=NEW.tenant_id AND m.branch_id=NEW.branch_id
    AND m.movement_type='sale' AND m.reference_type='sale' AND m.reference_id=NEW.id;
END;
