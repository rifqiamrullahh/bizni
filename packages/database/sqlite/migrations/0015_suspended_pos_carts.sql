-- Bizni SQLite — 0015 suspended POS carts
-- A suspended cart is a cashier convenience, not a sale or stock reservation.
CREATE TABLE suspended_carts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  label TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 100),
  lines_json TEXT NOT NULL CHECK (json_valid(lines_json)),
  customer_id TEXT,
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id),
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers(tenant_id, id)
) STRICT;
CREATE INDEX idx_suspended_carts_branch_updated ON suspended_carts(tenant_id, branch_id, updated_at DESC);
