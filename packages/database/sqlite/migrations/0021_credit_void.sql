-- Retain the original signed amounts for audit, exclude cancelled invoices from collection.
CREATE VIEW active_receivables AS
SELECT r.* FROM receivables r JOIN sales s ON s.tenant_id=r.tenant_id AND s.id=r.sale_id
WHERE s.status <> 'voided';

CREATE TRIGGER trg_credit_void_guard BEFORE UPDATE OF status ON sales
WHEN NEW.status='voided' AND EXISTS(
  SELECT 1 FROM receivables WHERE tenant_id=NEW.tenant_id AND sale_id=NEW.id AND paid_amount>0
)
BEGIN
  SELECT RAISE(ABORT,'Pembayaran piutang sudah tercatat. Pembatalan ditolak.');
END;

CREATE TRIGGER trg_cancelled_collection BEFORE INSERT ON receivable_payments
WHEN NOT EXISTS(SELECT 1 FROM active_receivables WHERE tenant_id=NEW.tenant_id AND id=NEW.receivable_id)
BEGIN
  SELECT RAISE(ABORT,'Piutang tidak aktif.');
END;
