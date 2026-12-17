-- Guard cumulative supplier returns against exceeding the purchase value.
-- Existing return item triggers update purchases.returned_amount after each item.
CREATE TRIGGER trg_purchase_return_balance_guard
BEFORE INSERT ON purchase_return_items
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1
    FROM purchase_returns r
    JOIN purchases p ON p.tenant_id = r.tenant_id AND p.id = r.purchase_id
    WHERE r.tenant_id = NEW.tenant_id
      AND r.id = NEW.purchase_return_id
      AND p.paid_amount + p.returned_amount + NEW.amount <= p.grand_total
  ) THEN RAISE(ABORT, 'Nilai retur melebihi sisa nilai pembelian') END;
END;
