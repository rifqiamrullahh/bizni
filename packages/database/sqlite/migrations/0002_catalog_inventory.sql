-- Bizni SQLite — 0002 catalog and inventory ledger
-- Quantities use integer milli-units (1 unit = 1,000).
-- Money uses integer Rupiah. Stock balances are a projection of the ledger.

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  parent_id TEXT,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, parent_id) REFERENCES categories(tenant_id, id)
) STRICT;
CREATE UNIQUE INDEX uq_categories_name
  ON categories(tenant_id, lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE brands (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) STRICT;
CREATE UNIQUE INDEX uq_brands_name
  ON brands(tenant_id, lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE units (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 30),
  allow_decimal INTEGER NOT NULL DEFAULT 0 CHECK (allow_decimal IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) STRICT;
CREATE UNIQUE INDEX uq_units_name ON units(tenant_id, lower(name));

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  description TEXT CHECK (description IS NULL OR length(description) <= 4000),
  category_id TEXT,
  brand_id TEXT,
  unit_id TEXT,
  image_path TEXT,
  has_variants INTEGER NOT NULL DEFAULT 0 CHECK (has_variants IN (0, 1)),
  track_stock INTEGER NOT NULL DEFAULT 1 CHECK (track_stock IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  deleted_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, category_id) REFERENCES categories(tenant_id, id),
  FOREIGN KEY (tenant_id, brand_id) REFERENCES brands(tenant_id, id),
  FOREIGN KEY (tenant_id, unit_id) REFERENCES units(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_products_tenant_active ON products(tenant_id, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_products_name ON products(tenant_id, name COLLATE NOCASE);

CREATE TABLE product_variants (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  sku TEXT NOT NULL CHECK (
    length(sku) BETWEEN 1 AND 64 AND sku NOT GLOB '*[^A-Za-z0-9._/-]*'
  ),
  name TEXT NOT NULL DEFAULT '' CHECK (length(name) <= 120),
  attributes_json TEXT NOT NULL DEFAULT '{}',
  cost_price INTEGER NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  sell_price INTEGER NOT NULL CHECK (sell_price >= 0),
  wholesale_price INTEGER CHECK (wholesale_price IS NULL OR wholesale_price >= 0),
  wholesale_min_qty_milli INTEGER CHECK (wholesale_min_qty_milli IS NULL OR wholesale_min_qty_milli > 0),
  member_price INTEGER CHECK (member_price IS NULL OR member_price >= 0),
  min_stock_milli INTEGER NOT NULL DEFAULT 0 CHECK (min_stock_milli >= 0),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, product_id) REFERENCES products(tenant_id, id) ON DELETE CASCADE,
  CHECK ((wholesale_price IS NULL) = (wholesale_min_qty_milli IS NULL))
) STRICT;
CREATE UNIQUE INDEX uq_variants_sku
  ON product_variants(tenant_id, lower(sku)) WHERE deleted_at IS NULL;
CREATE INDEX idx_variants_product ON product_variants(product_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX uq_variants_default
  ON product_variants(product_id) WHERE is_default = 1 AND deleted_at IS NULL;

CREATE TABLE product_barcodes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  barcode TEXT NOT NULL CHECK (
    length(barcode) BETWEEN 1 AND 64 AND barcode NOT GLOB '*[^A-Za-z0-9 .$/+%-]*'
  ),
  format TEXT NOT NULL DEFAULT 'CODE128'
    CHECK (format IN ('EAN13', 'EAN8', 'UPC', 'CODE128', 'CODE39')),
  is_primary INTEGER NOT NULL DEFAULT 1 CHECK (is_primary IN (0, 1)),
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, barcode),
  FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants(tenant_id, id) ON DELETE CASCADE
) STRICT;
CREATE INDEX idx_barcodes_variant ON product_barcodes(variant_id);
CREATE UNIQUE INDEX uq_barcodes_primary ON product_barcodes(variant_id) WHERE is_primary = 1;

CREATE TABLE branch_products (
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  sell_price INTEGER CHECK (sell_price IS NULL OR sell_price >= 0),
  is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1)),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (branch_id, variant_id),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants(tenant_id, id) ON DELETE CASCADE
) STRICT;
CREATE INDEX idx_branch_products_tenant ON branch_products(tenant_id);

CREATE TABLE stock_balances (
  tenant_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (warehouse_id, variant_id),
  FOREIGN KEY (tenant_id, warehouse_id) REFERENCES warehouses(tenant_id, id),
  FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants(tenant_id, id)
) STRICT;
CREATE INDEX idx_stock_balances_tenant ON stock_balances(tenant_id, variant_id);

CREATE TABLE stock_movements (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN (
    'initial', 'sale', 'sale_void', 'sale_return', 'purchase_receipt',
    'purchase_return', 'adjustment_in', 'adjustment_out', 'damage',
    'opname', 'transfer_out', 'transfer_in'
  )),
  quantity_milli INTEGER NOT NULL CHECK (quantity_milli <> 0),
  unit_cost INTEGER CHECK (unit_cost IS NULL OR unit_cost >= 0),
  balance_after_milli INTEGER,
  reference_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  note TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
  FOREIGN KEY (tenant_id, warehouse_id) REFERENCES warehouses(tenant_id, id),
  FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id),
  CHECK (
    (movement_type IN ('initial', 'sale_void', 'sale_return', 'purchase_receipt', 'adjustment_in', 'transfer_in') AND quantity_milli > 0)
    OR (movement_type IN ('sale', 'purchase_return', 'adjustment_out', 'damage', 'transfer_out') AND quantity_milli < 0)
    OR movement_type = 'opname'
  )
) STRICT;
CREATE INDEX idx_stock_movements_variant ON stock_movements(tenant_id, variant_id, created_at DESC);
CREATE INDEX idx_stock_movements_ref ON stock_movements(reference_type, reference_id);
CREATE INDEX idx_stock_movements_warehouse ON stock_movements(warehouse_id, created_at DESC);

CREATE TRIGGER trg_stock_movement_validate_branch
BEFORE INSERT ON stock_movements
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM warehouses w
    WHERE w.id = NEW.warehouse_id
      AND w.tenant_id = NEW.tenant_id
      AND w.branch_id = NEW.branch_id
  ) THEN RAISE(ABORT, 'Gudang tidak berada pada cabang yang dimaksud') END;
END;

CREATE TRIGGER trg_stock_movement_apply
AFTER INSERT ON stock_movements
BEGIN
  INSERT INTO stock_balances(tenant_id, warehouse_id, variant_id, quantity_milli, updated_at)
  VALUES (NEW.tenant_id, NEW.warehouse_id, NEW.variant_id, NEW.quantity_milli, NEW.created_at)
  ON CONFLICT(warehouse_id, variant_id) DO UPDATE SET
    quantity_milli = stock_balances.quantity_milli + excluded.quantity_milli,
    updated_at = excluded.updated_at;

  UPDATE stock_movements
  SET balance_after_milli = (
    SELECT quantity_milli FROM stock_balances
    WHERE warehouse_id = NEW.warehouse_id AND variant_id = NEW.variant_id
  )
  WHERE id = NEW.id;
END;
