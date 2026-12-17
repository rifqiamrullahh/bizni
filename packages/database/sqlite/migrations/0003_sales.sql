-- Bizni SQLite — 0003 sales, payments, customers, and cash sessions
-- Rupiah is stored as integer; quantity is stored as integer milli-units.
-- This migration contains structural invariants only. Transaction workflows
-- will be implemented in the local domain/application layer with atomic writes.

CREATE TABLE memberships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  min_total_spent INTEGER NOT NULL DEFAULT 0 CHECK (min_total_spent >= 0),
  discount_bp INTEGER NOT NULL DEFAULT 0 CHECK (discount_bp BETWEEN 0 AND 10000),
  point_multiplier_bp INTEGER NOT NULL DEFAULT 10000 CHECK (point_multiplier_bp BETWEEN 0 AND 100000),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) STRICT;
CREATE UNIQUE INDEX uq_memberships_name
  ON memberships(tenant_id, lower(name));

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  whatsapp TEXT CHECK (
    whatsapp IS NULL OR (
      length(whatsapp) BETWEEN 6 AND 20
      AND whatsapp NOT GLOB '*[^0-9+]*'
    )
  ),
  email TEXT,
  address TEXT,
  member_number TEXT,
  membership_id TEXT,
  is_member INTEGER NOT NULL DEFAULT 0 CHECK (is_member IN (0, 1)),
  points_balance INTEGER NOT NULL DEFAULT 0 CHECK (points_balance >= 0),
  total_spent INTEGER NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  credit_limit INTEGER CHECK (credit_limit IS NULL OR credit_limit >= 0),
  note TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, membership_id) REFERENCES memberships(tenant_id, id)
) STRICT;
CREATE UNIQUE INDEX uq_customers_member_no
  ON customers(tenant_id, member_number)
  WHERE member_number IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX uq_customers_whatsapp
  ON customers(tenant_id, whatsapp)
  WHERE whatsapp IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_customers_name
  ON customers(tenant_id, name COLLATE NOCASE)
  WHERE deleted_at IS NULL;

CREATE TABLE payment_methods (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('cash', 'transfer', 'qris', 'ewallet', 'card', 'credit')),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  account_info TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) STRICT;
CREATE UNIQUE INDEX uq_payment_methods_name
  ON payment_methods(tenant_id, lower(name));

CREATE TABLE cash_sessions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  cashier_id TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  opening_cash INTEGER NOT NULL DEFAULT 0 CHECK (opening_cash >= 0),
  closed_at TEXT,
  expected_cash INTEGER CHECK (expected_cash IS NULL OR expected_cash >= 0),
  counted_cash INTEGER CHECK (counted_cash IS NULL OR counted_cash >= 0),
  note TEXT,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
  FOREIGN KEY (cashier_id) REFERENCES profiles(id)
) STRICT;
CREATE UNIQUE INDEX uq_cash_sessions_open
  ON cash_sessions(branch_id, cashier_id)
  WHERE closed_at IS NULL;
CREATE INDEX idx_cash_sessions_tenant_opened
  ON cash_sessions(tenant_id, opened_at DESC);

CREATE TABLE cash_movements (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  cash_session_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('cash_in', 'cash_out', 'expense')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (tenant_id, cash_session_id) REFERENCES cash_sessions(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_cash_movements_session
  ON cash_movements(tenant_id, cash_session_id, created_at);
CREATE TRIGGER trg_cash_movements_immutable_update
BEFORE UPDATE ON cash_movements
BEGIN
  SELECT RAISE(ABORT, 'Pergerakan kas bersifat append-only');
END;
CREATE TRIGGER trg_cash_movements_immutable_delete
BEFORE DELETE ON cash_movements
BEGIN
  SELECT RAISE(ABORT, 'Pergerakan kas bersifat append-only');
END;

CREATE TABLE invoice_sequences (
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  doc_type TEXT NOT NULL DEFAULT 'sale' CHECK (length(doc_type) BETWEEN 1 AND 30),
  period TEXT NOT NULL CHECK (length(period) = 10),
  last_value INTEGER NOT NULL DEFAULT 0 CHECK (last_value >= 0),
  PRIMARY KEY (branch_id, doc_type, period),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id) ON DELETE CASCADE
) STRICT;

CREATE TABLE sales (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  client_tx_id TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  cashier_id TEXT NOT NULL,
  customer_id TEXT,
  cash_session_id TEXT,
  status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('completed', 'voided', 'partially_returned', 'returned')),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('paid', 'partial', 'unpaid')),
  price_tier TEXT NOT NULL DEFAULT 'retail'
    CHECK (price_tier IN ('retail', 'member', 'wholesale')),
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  item_discount_total INTEGER NOT NULL DEFAULT 0 CHECK (item_discount_total >= 0),
  transaction_discount INTEGER NOT NULL DEFAULT 0 CHECK (transaction_discount >= 0),
  taxable_amount INTEGER NOT NULL CHECK (taxable_amount >= 0),
  tax_rate_bp INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bp BETWEEN 0 AND 10000),
  tax_inclusive INTEGER NOT NULL DEFAULT 0 CHECK (tax_inclusive IN (0, 1)),
  tax_amount INTEGER NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  shipping_fee INTEGER NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
  grand_total INTEGER NOT NULL CHECK (grand_total >= 0),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  tendered_amount INTEGER NOT NULL DEFAULT 0 CHECK (tendered_amount >= 0),
  change_amount INTEGER NOT NULL DEFAULT 0 CHECK (change_amount >= 0),
  due_amount INTEGER NOT NULL DEFAULT 0 CHECK (due_amount >= 0),
  due_date TEXT,
  total_cost INTEGER NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  source TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'offline')),
  device_id TEXT,
  client_created_at TEXT,
  needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1)),
  review_reason TEXT,
  voided_at TEXT,
  voided_by TEXT,
  void_reason TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_tx_id),
  UNIQUE (tenant_id, invoice_number),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
  FOREIGN KEY (tenant_id, warehouse_id) REFERENCES warehouses(tenant_id, id),
  FOREIGN KEY (cashier_id) REFERENCES profiles(id),
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers(tenant_id, id),
  FOREIGN KEY (tenant_id, cash_session_id) REFERENCES cash_sessions(tenant_id, id),
  FOREIGN KEY (voided_by) REFERENCES profiles(id),
  CHECK (
    grand_total = taxable_amount
      + (CASE WHEN tax_inclusive = 1 THEN 0 ELSE tax_amount END)
      + shipping_fee
  ),
  CHECK (paid_amount + due_amount = grand_total),
  CHECK (due_amount = 0 OR customer_id IS NOT NULL)
) STRICT;
CREATE INDEX idx_sales_tenant_date ON sales(tenant_id, created_at DESC);
CREATE INDEX idx_sales_branch_date ON sales(branch_id, created_at DESC);
CREATE INDEX idx_sales_customer ON sales(customer_id, created_at DESC)
  WHERE customer_id IS NOT NULL;
CREATE INDEX idx_sales_cashier ON sales(tenant_id, cashier_id, created_at DESC);

CREATE TRIGGER trg_sales_validate_location
BEFORE INSERT ON sales
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM warehouses w
    WHERE w.tenant_id = NEW.tenant_id
      AND w.id = NEW.warehouse_id
      AND w.branch_id = NEW.branch_id
  ) THEN RAISE(ABORT, 'Gudang penjualan tidak sesuai dengan cabang') END;

  SELECT CASE WHEN NEW.cash_session_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM cash_sessions cs
    WHERE cs.tenant_id = NEW.tenant_id
      AND cs.id = NEW.cash_session_id
      AND cs.branch_id = NEW.branch_id
      AND cs.cashier_id = NEW.cashier_id
      AND cs.closed_at IS NULL
  ) THEN RAISE(ABORT, 'Sesi kas tidak sesuai atau sudah ditutup') END;
END;

CREATE TRIGGER trg_sales_guard_update
BEFORE UPDATE ON sales
WHEN
  NEW.grand_total IS NOT OLD.grand_total
  OR NEW.subtotal IS NOT OLD.subtotal
  OR NEW.tax_amount IS NOT OLD.tax_amount
  OR NEW.invoice_number IS NOT OLD.invoice_number
  OR NEW.client_tx_id IS NOT OLD.client_tx_id
  OR NEW.tenant_id IS NOT OLD.tenant_id
  OR NEW.branch_id IS NOT OLD.branch_id
BEGIN
  SELECT RAISE(ABORT, 'Nilai transaksi penjualan yang sudah tercatat tidak dapat diubah');
END;
CREATE TRIGGER trg_sales_no_delete
BEFORE DELETE ON sales
BEGIN
  SELECT RAISE(ABORT, 'Transaksi penjualan tidak dapat dihapus; gunakan void atau retur');
END;

CREATE TABLE sale_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  variant_name TEXT NOT NULL DEFAULT '',
  sku TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK (quantity_milli > 0),
  unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
  price_tier TEXT NOT NULL DEFAULT 'retail'
    CHECK (price_tier IN ('retail', 'member', 'wholesale')),
  unit_cost INTEGER NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  line_subtotal INTEGER NOT NULL CHECK (line_subtotal >= 0),
  discount_amount INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  line_total INTEGER NOT NULL CHECK (line_total >= 0),
  returned_quantity_milli INTEGER NOT NULL DEFAULT 0
    CHECK (returned_quantity_milli >= 0),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, sale_id) REFERENCES sales(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants(tenant_id, id),
  CHECK (line_total = line_subtotal - discount_amount),
  CHECK (returned_quantity_milli <= quantity_milli)
) STRICT;
CREATE INDEX idx_sale_items_sale ON sale_items(sale_id);
CREATE INDEX idx_sale_items_variant ON sale_items(tenant_id, variant_id);

CREATE TABLE sale_payments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  payment_method_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('cash', 'transfer', 'qris', 'ewallet', 'card', 'credit')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  tendered INTEGER NOT NULL CHECK (tendered >= amount),
  reference TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (tenant_id, sale_id) REFERENCES sales(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, payment_method_id) REFERENCES payment_methods(tenant_id, id)
) STRICT;
CREATE INDEX idx_sale_payments_sale ON sale_payments(sale_id);
CREATE TRIGGER trg_sale_payments_immutable_update
BEFORE UPDATE ON sale_payments
BEGIN
  SELECT RAISE(ABORT, 'Pembayaran penjualan bersifat append-only');
END;
CREATE TRIGGER trg_sale_payments_immutable_delete
BEFORE DELETE ON sale_payments
BEGIN
  SELECT RAISE(ABORT, 'Pembayaran penjualan bersifat append-only');
END;

CREATE TABLE sale_discounts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sale_id TEXT NOT NULL,
  sale_item_id TEXT,
  scope TEXT NOT NULL CHECK (scope IN ('item', 'transaction', 'member')),
  kind TEXT NOT NULL CHECK (kind IN ('percent', 'amount')),
  value INTEGER NOT NULL CHECK (value >= 0),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  reason TEXT,
  approved_by TEXT,
  FOREIGN KEY (tenant_id, sale_id) REFERENCES sales(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, sale_item_id) REFERENCES sale_items(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (approved_by) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_sale_discounts_sale ON sale_discounts(sale_id);

CREATE TABLE held_sales (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  cashier_id TEXT NOT NULL,
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  cart_json TEXT NOT NULL CHECK (json_valid(cart_json)),
  created_at TEXT NOT NULL,
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (cashier_id) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_held_sales_branch ON held_sales(branch_id, created_at DESC);

CREATE TABLE idempotency_keys (
  tenant_id TEXT NOT NULL,
  key TEXT NOT NULL,
  scope TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_json TEXT CHECK (response_json IS NULL OR json_valid(response_json)),
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, scope, key),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX idx_idempotency_created ON idempotency_keys(created_at);
