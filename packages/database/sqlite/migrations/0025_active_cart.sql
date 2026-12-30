-- A live basket belongs to one drawer. Receipts and stock still use the sales ledger.
CREATE TABLE pos_active_carts (
  cash_session_id TEXT PRIMARY KEY REFERENCES cash_sessions(id) ON DELETE CASCADE,
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  updated_at TEXT NOT NULL
) STRICT;

-- The draft disappears in the same commit as the sale, or survives its rollback.
CREATE TRIGGER pos_finish_active_cart AFTER INSERT ON sales
WHEN NEW.cash_session_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM pos_checkout_intents i WHERE i.tenant_id=NEW.tenant_id
    AND i.branch_id=NEW.branch_id AND i.user_id=NEW.cashier_id AND i.client_tx_id=NEW.client_tx_id
)
BEGIN
  DELETE FROM pos_active_carts WHERE cash_session_id=NEW.cash_session_id;
END;
