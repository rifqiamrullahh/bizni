-- Bizni SQLite — 0006 receivables and loyalty ledgers
-- Financial values are integer Rupiah. Points are integer units.
-- Application services must create/update all related records atomically.

CREATE TABLE loyalty_rules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
  spend_per_point INTEGER NOT NULL DEFAULT 10000 CHECK (spend_per_point > 0),
  point_value INTEGER NOT NULL DEFAULT 100 CHECK (point_value >= 0),
  min_redeem_points INTEGER NOT NULL DEFAULT 0 CHECK (min_redeem_points >= 0),
  max_redeem_bp INTEGER NOT NULL DEFAULT 5000 CHECK (max_redeem_bp BETWEEN 0 AND 10000),
  expiry_days INTEGER CHECK (expiry_days IS NULL OR expiry_days > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) STRICT;

CREATE TABLE loyalty_transactions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('earn', 'redeem', 'expire', 'adjust', 'reverse')),
  points INTEGER NOT NULL CHECK (points <> 0),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  sale_id TEXT,
  expires_at TEXT,
  note TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers(tenant_id, id),
  FOREIGN KEY (tenant_id, sale_id) REFERENCES sales(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id),
  CHECK (
    (type = 'earn' AND points > 0)
    OR (type IN ('redeem', 'expire') AND points < 0)
    OR type IN ('adjust', 'reverse')
  )
) STRICT;
CREATE INDEX idx_loyalty_tx_customer ON loyalty_transactions(tenant_id, customer_id, created_at DESC);

CREATE TRIGGER trg_loyalty_tx_validate
BEFORE INSERT ON loyalty_transactions
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM customers c
    WHERE c.tenant_id = NEW.tenant_id
      AND c.id = NEW.customer_id
      AND c.points_balance + NEW.points = NEW.balance_after
      AND c.points_balance + NEW.points >= 0
  ) THEN RAISE(ABORT, 'Saldo poin pelanggan tidak konsisten atau tidak mencukupi') END;
END;
CREATE TRIGGER trg_loyalty_tx_apply
AFTER INSERT ON loyalty_transactions
BEGIN
  UPDATE customers
  SET points_balance = NEW.balance_after,
      updated_at = NEW.created_at
  WHERE tenant_id = NEW.tenant_id AND id = NEW.customer_id;
END;
CREATE TRIGGER trg_loyalty_tx_immutable_update
BEFORE UPDATE ON loyalty_transactions BEGIN
  SELECT RAISE(ABORT, 'Ledger poin bersifat append-only');
END;
CREATE TRIGGER trg_loyalty_tx_immutable_delete
BEFORE DELETE ON loyalty_transactions BEGIN
  SELECT RAISE(ABORT, 'Ledger poin tidak dapat dihapus');
END;

CREATE TABLE loyalty_redemptions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  sale_id TEXT,
  loyalty_transaction_id TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points > 0),
  value_amount INTEGER NOT NULL CHECK (value_amount >= 0),
  created_at TEXT NOT NULL,
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers(tenant_id, id),
  FOREIGN KEY (tenant_id, sale_id) REFERENCES sales(tenant_id, id),
  FOREIGN KEY (tenant_id, loyalty_transaction_id) REFERENCES loyalty_transactions(tenant_id, id)
) STRICT;
CREATE INDEX idx_loyalty_redemptions_sale ON loyalty_redemptions(tenant_id, sale_id)
  WHERE sale_id IS NOT NULL;

CREATE TRIGGER trg_loyalty_redemptions_validate
BEFORE INSERT ON loyalty_redemptions
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM loyalty_transactions lt
    WHERE lt.tenant_id = NEW.tenant_id
      AND lt.id = NEW.loyalty_transaction_id
      AND lt.customer_id = NEW.customer_id
      AND lt.type = 'redeem'
      AND lt.points = -NEW.points
  ) THEN RAISE(ABORT, 'Penukaran poin tidak sesuai dengan ledger poin pelanggan') END;
  SELECT CASE WHEN NEW.sale_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM sales s
    WHERE s.tenant_id = NEW.tenant_id
      AND s.id = NEW.sale_id
      AND s.customer_id = NEW.customer_id
  ) THEN RAISE(ABORT, 'Penukaran poin harus terkait penjualan pelanggan yang sama') END;
END;
CREATE TRIGGER trg_loyalty_redemptions_immutable_update
BEFORE UPDATE ON loyalty_redemptions BEGIN
  SELECT RAISE(ABORT, 'Penukaran poin bersifat append-only');
END;
CREATE TRIGGER trg_loyalty_redemptions_immutable_delete
BEFORE DELETE ON loyalty_redemptions BEGIN
  SELECT RAISE(ABORT, 'Penukaran poin tidak dapat dihapus');
END;

CREATE TABLE receivables (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  original_amount INTEGER NOT NULL CHECK (original_amount > 0),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  balance INTEGER GENERATED ALWAYS AS (original_amount - paid_amount) STORED,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partial', 'paid')),
  due_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, sale_id),
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers(tenant_id, id),
  FOREIGN KEY (tenant_id, sale_id) REFERENCES sales(tenant_id, id),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
  CHECK (paid_amount <= original_amount)
) STRICT;
CREATE INDEX idx_receivables_open ON receivables(tenant_id, due_date)
  WHERE status IN ('open', 'partial');
CREATE INDEX idx_receivables_customer ON receivables(tenant_id, customer_id, created_at DESC);

CREATE TRIGGER trg_receivables_validate
BEFORE INSERT ON receivables
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM sales s
    WHERE s.tenant_id = NEW.tenant_id
      AND s.id = NEW.sale_id
      AND s.customer_id = NEW.customer_id
      AND s.branch_id = NEW.branch_id
      AND s.due_amount = NEW.original_amount
      AND s.due_amount > 0
      AND s.status = 'completed'
  ) THEN RAISE(ABORT, 'Piutang harus sesuai dengan sisa tagihan penjualan pelanggan') END;
END;

CREATE TABLE receivable_payments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  receivable_id TEXT NOT NULL,
  payment_method_id TEXT NOT NULL,
  client_tx_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  reference TEXT,
  paid_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  UNIQUE (tenant_id, client_tx_id),
  FOREIGN KEY (tenant_id, receivable_id) REFERENCES receivables(tenant_id, id),
  FOREIGN KEY (tenant_id, payment_method_id) REFERENCES payment_methods(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_receivable_payments_receivable ON receivable_payments(tenant_id, receivable_id, paid_at);

CREATE TRIGGER trg_receivable_payments_validate
BEFORE INSERT ON receivable_payments
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM receivables r
    JOIN payment_methods pm ON pm.tenant_id = r.tenant_id
      AND pm.id = NEW.payment_method_id AND pm.is_active = 1 AND pm.type <> 'credit'
    WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.receivable_id
      AND r.paid_amount + NEW.amount <= r.original_amount
  ) THEN RAISE(ABORT, 'Pembayaran piutang tidak valid atau melebihi saldo') END;
END;
CREATE TRIGGER trg_receivable_payments_apply
AFTER INSERT ON receivable_payments
BEGIN
  UPDATE receivables
  SET paid_amount = paid_amount + NEW.amount,
      status = CASE
        WHEN paid_amount + NEW.amount >= original_amount THEN 'paid'
        WHEN paid_amount + NEW.amount > 0 THEN 'partial'
        ELSE 'open' END,
      updated_at = NEW.paid_at
  WHERE tenant_id = NEW.tenant_id AND id = NEW.receivable_id;

  UPDATE sales
  SET paid_amount = paid_amount + NEW.amount,
      due_amount = due_amount - NEW.amount,
      payment_status = CASE
        WHEN due_amount - NEW.amount = 0 THEN 'paid'
        ELSE 'partial' END
  WHERE tenant_id = NEW.tenant_id
    AND id = (SELECT sale_id FROM receivables
      WHERE tenant_id = NEW.tenant_id AND id = NEW.receivable_id);
END;
CREATE TRIGGER trg_receivable_payments_immutable_update
BEFORE UPDATE ON receivable_payments BEGIN
  SELECT RAISE(ABORT, 'Pembayaran piutang bersifat append-only');
END;
CREATE TRIGGER trg_receivable_payments_immutable_delete
BEFORE DELETE ON receivable_payments BEGIN
  SELECT RAISE(ABORT, 'Pembayaran piutang tidak dapat dihapus');
END;

CREATE TABLE receivable_reminders (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  receivable_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp', 'email', 'manual')),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 4000),
  sent_at TEXT NOT NULL,
  sent_by TEXT,
  FOREIGN KEY (tenant_id, receivable_id) REFERENCES receivables(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (sent_by) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_receivable_reminders_receivable ON receivable_reminders(tenant_id, receivable_id, sent_at DESC);

CREATE TRIGGER trg_receivables_guard_update
BEFORE UPDATE ON receivables
WHEN
  NEW.tenant_id IS NOT OLD.tenant_id
  OR NEW.customer_id IS NOT OLD.customer_id
  OR NEW.sale_id IS NOT OLD.sale_id
  OR NEW.branch_id IS NOT OLD.branch_id
  OR NEW.original_amount IS NOT OLD.original_amount
  OR NEW.paid_amount < OLD.paid_amount
BEGIN
  SELECT RAISE(ABORT, 'Identitas dan saldo pembayaran piutang tidak dapat diubah mundur');
END;
CREATE TRIGGER trg_receivables_no_delete
BEFORE DELETE ON receivables BEGIN
  SELECT RAISE(ABORT, 'Piutang tidak dapat dihapus; gunakan pembayaran atau penyesuaian terkontrol');
END;
