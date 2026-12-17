-- Bizni SQLite — 0007 loyalty sale idempotency
-- A sale can create at most one earning and one reversal ledger entry.
-- The ledger remains append-only; this index prevents duplicate automatic accrual.
CREATE UNIQUE INDEX idx_loyalty_sale_event_unique
  ON loyalty_transactions(tenant_id, sale_id, type)
  WHERE sale_id IS NOT NULL AND type IN ('earn', 'reverse');
