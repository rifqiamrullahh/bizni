-- Bizni SQLite — 0008 proportional loyalty reversal for sale returns
-- Keep loyalty history append-only while allowing one reversal event per return.
ALTER TABLE loyalty_transactions
  ADD COLUMN sale_return_id TEXT
  REFERENCES sale_returns(tenant_id, id);

DROP INDEX idx_loyalty_sale_event_unique;

CREATE UNIQUE INDEX idx_loyalty_sale_earn_unique
  ON loyalty_transactions(tenant_id, sale_id)
  WHERE sale_id IS NOT NULL AND type = 'earn';

CREATE UNIQUE INDEX idx_loyalty_sale_void_reverse_unique
  ON loyalty_transactions(tenant_id, sale_id)
  WHERE sale_id IS NOT NULL AND type = 'reverse' AND sale_return_id IS NULL;

CREATE UNIQUE INDEX idx_loyalty_return_reverse_unique
  ON loyalty_transactions(tenant_id, sale_return_id)
  WHERE sale_return_id IS NOT NULL AND type = 'reverse';

CREATE TRIGGER trg_loyalty_return_reverse_validate
BEFORE INSERT ON loyalty_transactions
WHEN NEW.sale_return_id IS NOT NULL
BEGIN
  SELECT CASE WHEN NEW.type <> 'reverse' OR NOT EXISTS (
    SELECT 1
    FROM sale_returns r
    JOIN sales s ON s.tenant_id = r.tenant_id AND s.id = r.sale_id
    WHERE r.tenant_id = NEW.tenant_id
      AND r.id = NEW.sale_return_id
      AND r.sale_id = NEW.sale_id
      AND s.customer_id = NEW.customer_id
  ) THEN RAISE(ABORT, 'Pembalikan poin retur harus sesuai dengan pelanggan dan penjualan') END;
END;

CREATE TRIGGER trg_sale_returns_refund_limit
BEFORE INSERT ON sale_returns
BEGIN
  SELECT CASE WHEN NEW.refund_amount + COALESCE((
    SELECT SUM(refund_amount)
    FROM sale_returns
    WHERE tenant_id = NEW.tenant_id AND sale_id = NEW.sale_id
  ), 0) > (
    SELECT grand_total FROM sales
    WHERE tenant_id = NEW.tenant_id AND id = NEW.sale_id
  ) THEN RAISE(ABORT, 'Total pengembalian dana melebihi total penjualan') END;
END;
