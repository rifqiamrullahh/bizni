-- Bizni SQLite — 0012 stocktake sessions
CREATE TABLE stocktakes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'completed', 'cancelled')),
  note TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
  FOREIGN KEY (tenant_id, warehouse_id) REFERENCES warehouses(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id),
  CHECK ((status = 'completed' AND completed_at IS NOT NULL) OR status <> 'completed')
) STRICT;
CREATE INDEX idx_stocktakes_branch_created ON stocktakes(tenant_id, branch_id, created_at DESC);

CREATE TABLE stocktake_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  stocktake_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  expected_quantity_milli INTEGER NOT NULL,
  counted_quantity_milli INTEGER CHECK (counted_quantity_milli IS NULL OR counted_quantity_milli >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (stocktake_id, variant_id),
  FOREIGN KEY (tenant_id, stocktake_id) REFERENCES stocktakes(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, warehouse_id) REFERENCES warehouses(tenant_id, id),
  FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants(tenant_id, id)
) STRICT;
CREATE INDEX idx_stocktake_items_session ON stocktake_items(tenant_id, stocktake_id);
