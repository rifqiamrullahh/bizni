-- Bizni SQLite — 0013 warehouse transfers
-- Transfers are same-branch, append-only stock ledger operations.
CREATE TABLE stock_transfers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  source_warehouse_id TEXT NOT NULL,
  destination_warehouse_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'in_transit', 'completed', 'cancelled')),
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  client_tx_id TEXT NOT NULL CHECK (length(client_tx_id) BETWEEN 1 AND 64),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  dispatched_at TEXT,
  completed_at TEXT,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_tx_id),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
  FOREIGN KEY (tenant_id, source_warehouse_id) REFERENCES warehouses(tenant_id, id),
  FOREIGN KEY (tenant_id, destination_warehouse_id) REFERENCES warehouses(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id),
  CHECK (source_warehouse_id <> destination_warehouse_id),
  CHECK ((status IN ('in_transit', 'completed') AND dispatched_at IS NOT NULL) OR status IN ('draft', 'cancelled')),
  CHECK ((status = 'completed' AND completed_at IS NOT NULL) OR status <> 'completed')
) STRICT;
CREATE INDEX idx_stock_transfers_branch_created
  ON stock_transfers(tenant_id, branch_id, created_at DESC);

CREATE TABLE stock_transfer_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  transfer_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK (quantity_milli > 0),
  received_quantity_milli INTEGER NOT NULL DEFAULT 0
    CHECK (received_quantity_milli >= 0 AND received_quantity_milli <= quantity_milli),
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (transfer_id, variant_id),
  FOREIGN KEY (tenant_id, transfer_id) REFERENCES stock_transfers(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants(tenant_id, id)
) STRICT;
CREATE INDEX idx_stock_transfer_items_transfer
  ON stock_transfer_items(tenant_id, transfer_id);

CREATE TABLE stock_transfer_receipts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  transfer_id TEXT NOT NULL,
  client_tx_id TEXT NOT NULL CHECK (length(client_tx_id) BETWEEN 1 AND 64),
  request_hash TEXT NOT NULL CHECK (length(request_hash) = 64),
  received_by TEXT NOT NULL,
  received_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_tx_id),
  FOREIGN KEY (tenant_id, transfer_id) REFERENCES stock_transfers(tenant_id, id),
  FOREIGN KEY (received_by) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_stock_transfer_receipts_transfer
  ON stock_transfer_receipts(tenant_id, transfer_id, received_at);

CREATE TABLE stock_transfer_receipt_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  receipt_id TEXT NOT NULL,
  transfer_item_id TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK (quantity_milli > 0),
  UNIQUE (tenant_id, id),
  UNIQUE (receipt_id, transfer_item_id),
  FOREIGN KEY (tenant_id, receipt_id) REFERENCES stock_transfer_receipts(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, transfer_item_id) REFERENCES stock_transfer_items(tenant_id, id)
) STRICT;

CREATE TRIGGER trg_stock_transfer_validate_warehouses
BEFORE INSERT ON stock_transfers
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM warehouses s
    JOIN warehouses d ON d.tenant_id = s.tenant_id
    WHERE s.tenant_id = NEW.tenant_id AND s.id = NEW.source_warehouse_id
      AND d.id = NEW.destination_warehouse_id
      AND s.branch_id = NEW.branch_id AND d.branch_id = NEW.branch_id
      AND s.status = 'active' AND d.status = 'active'
  ) THEN RAISE(ABORT, 'Gudang transfer harus aktif dan berada pada cabang yang sama') END;
END;
