-- Bizni SQLite — 0016 durable POS checkout recovery
-- A prepared checkout survives renderer/app restarts until it is resolved.
CREATE TABLE pos_checkout_intents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  client_tx_id TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, client_tx_id),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
  FOREIGN KEY (user_id) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_pos_checkout_intents_owner
  ON pos_checkout_intents(tenant_id, branch_id, user_id, created_at);
