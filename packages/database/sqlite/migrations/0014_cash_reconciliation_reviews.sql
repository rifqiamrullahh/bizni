-- Bizni SQLite — 0014 immutable cash reconciliation reviews
CREATE TABLE cash_reconciliation_reviews (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  cash_session_id TEXT NOT NULL,
  reviewed_by TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  note TEXT NOT NULL CHECK (length(trim(note)) BETWEEN 5 AND 1000),
  UNIQUE (tenant_id, cash_session_id),
  FOREIGN KEY (tenant_id, cash_session_id) REFERENCES cash_sessions(tenant_id, id),
  FOREIGN KEY (reviewed_by) REFERENCES profiles(id)
) STRICT;

CREATE TRIGGER trg_cash_reconciliation_reviews_closed_only
BEFORE INSERT ON cash_reconciliation_reviews
WHEN NOT EXISTS (SELECT 1 FROM cash_sessions cs WHERE cs.tenant_id=NEW.tenant_id AND cs.id=NEW.cash_session_id AND cs.closed_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'Pemeriksaan hanya untuk sesi kas yang sudah ditutup'); END;

CREATE TRIGGER trg_cash_reconciliation_reviews_immutable_update
BEFORE UPDATE ON cash_reconciliation_reviews
BEGIN SELECT RAISE(ABORT, 'Catatan pemeriksaan kas bersifat immutable'); END;

CREATE TRIGGER trg_cash_reconciliation_reviews_immutable_delete
BEFORE DELETE ON cash_reconciliation_reviews
BEGIN SELECT RAISE(ABORT, 'Catatan pemeriksaan kas bersifat immutable'); END;
