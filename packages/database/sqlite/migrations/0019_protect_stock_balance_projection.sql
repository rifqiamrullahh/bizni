-- Bizni SQLite — 0019 protect the stock balance projection
-- stock_balances is a cached projection of the append-only stock_movements
-- ledger. Reject direct writes that make the projection disagree with ledger.
-- The stock movement AFTER INSERT trigger remains the sole valid writer.

CREATE TRIGGER trg_stock_balances_projection_guard_insert_v19
AFTER INSERT ON stock_balances
WHEN NEW.quantity_milli <> COALESCE((
  SELECT SUM(quantity_milli)
  FROM stock_movements
  WHERE tenant_id = NEW.tenant_id
    AND warehouse_id = NEW.warehouse_id
    AND variant_id = NEW.variant_id
), 0)
BEGIN
  SELECT RAISE(ABORT, 'Saldo stok harus sesuai dengan buku mutasi stok');
END;

CREATE TRIGGER trg_stock_balances_projection_guard_update_v19
AFTER UPDATE ON stock_balances
WHEN NEW.quantity_milli <> COALESCE((
  SELECT SUM(quantity_milli)
  FROM stock_movements
  WHERE tenant_id = NEW.tenant_id
    AND warehouse_id = NEW.warehouse_id
    AND variant_id = NEW.variant_id
), 0)
BEGIN
  SELECT RAISE(ABORT, 'Saldo stok harus sesuai dengan buku mutasi stok');
END;

CREATE TRIGGER trg_stock_balances_projection_guard_delete_v19
AFTER DELETE ON stock_balances
WHEN COALESCE((
  SELECT SUM(quantity_milli)
  FROM stock_movements
  WHERE tenant_id = OLD.tenant_id
    AND warehouse_id = OLD.warehouse_id
    AND variant_id = OLD.variant_id
), 0) <> 0
BEGIN
  SELECT RAISE(ABORT, 'Saldo stok harus sesuai dengan buku mutasi stok');
END;
