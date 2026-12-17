-- Bizni SQLite — 0005 purchasing, receipts, supplier payments and returns
-- Quantities are milli-units; all monetary values are integer Rupiah.
-- Receipt/return headers and ledgers are append-only. Insert a complete
-- workflow inside one adapter.transaction() call.

CREATE TABLE suppliers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  payment_term_days INTEGER NOT NULL DEFAULT 0 CHECK (payment_term_days BETWEEN 0 AND 365),
  note TEXT,
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX idx_suppliers_name ON suppliers(tenant_id, name COLLATE NOCASE)
  WHERE deleted_at IS NULL;

CREATE TABLE purchases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  supplier_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  client_tx_id TEXT NOT NULL,
  po_number TEXT NOT NULL,
  supplier_invoice_number TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'ordered', 'partially_received', 'received', 'canceled')),
  order_date TEXT NOT NULL,
  due_date TEXT,
  subtotal INTEGER NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount_amount INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  additional_cost INTEGER NOT NULL DEFAULT 0 CHECK (additional_cost >= 0),
  tax_amount INTEGER NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  grand_total INTEGER NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  returned_amount INTEGER NOT NULL DEFAULT 0 CHECK (returned_amount >= 0),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
  note TEXT,
  created_by TEXT,
  received_at TEXT,
  received_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_tx_id),
  UNIQUE (tenant_id, po_number),
  FOREIGN KEY (tenant_id, supplier_id) REFERENCES suppliers(tenant_id, id),
  FOREIGN KEY (tenant_id, branch_id) REFERENCES branches(tenant_id, id),
  FOREIGN KEY (tenant_id, warehouse_id) REFERENCES warehouses(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id),
  FOREIGN KEY (received_by) REFERENCES profiles(id),
  CHECK (returned_amount <= grand_total)
) STRICT;
CREATE INDEX idx_purchases_tenant_date ON purchases(tenant_id, order_date DESC);
CREATE INDEX idx_purchases_supplier ON purchases(tenant_id, supplier_id, order_date DESC);

CREATE TABLE purchase_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  purchase_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK (quantity_milli > 0),
  received_quantity_milli INTEGER NOT NULL DEFAULT 0
    CHECK (received_quantity_milli >= 0 AND received_quantity_milli <= quantity_milli),
  unit_cost INTEGER NOT NULL CHECK (unit_cost >= 0),
  discount_amount INTEGER NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  line_total INTEGER NOT NULL CHECK (line_total >= 0),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, purchase_id) REFERENCES purchases(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants(tenant_id, id)
) STRICT;
CREATE INDEX idx_purchase_items_purchase ON purchase_items(tenant_id, purchase_id);
CREATE INDEX idx_purchase_items_variant ON purchase_items(tenant_id, variant_id);

CREATE TABLE purchase_receipts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  purchase_id TEXT NOT NULL,
  client_tx_id TEXT NOT NULL,
  received_at TEXT NOT NULL,
  received_by TEXT NOT NULL,
  note TEXT,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_tx_id),
  FOREIGN KEY (tenant_id, purchase_id) REFERENCES purchases(tenant_id, id),
  FOREIGN KEY (received_by) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_purchase_receipts_purchase ON purchase_receipts(tenant_id, purchase_id, received_at DESC);

CREATE TABLE purchase_receipt_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  receipt_id TEXT NOT NULL,
  purchase_item_id TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK (quantity_milli > 0),
  unit_cost INTEGER NOT NULL CHECK (unit_cost >= 0),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, receipt_id) REFERENCES purchase_receipts(tenant_id, id),
  FOREIGN KEY (tenant_id, purchase_item_id) REFERENCES purchase_items(tenant_id, id)
) STRICT;
CREATE INDEX idx_purchase_receipt_items_receipt ON purchase_receipt_items(receipt_id);

CREATE TRIGGER trg_purchase_receipt_items_validate
BEFORE INSERT ON purchase_receipt_items
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM purchase_receipts r
    JOIN purchases p ON p.tenant_id = r.tenant_id AND p.id = r.purchase_id
    JOIN purchase_items pi ON pi.tenant_id = p.tenant_id
      AND pi.purchase_id = p.id AND pi.id = NEW.purchase_item_id
    WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.receipt_id
      AND p.status IN ('ordered', 'partially_received')
      AND pi.received_quantity_milli + NEW.quantity_milli <= pi.quantity_milli
  ) THEN RAISE(ABORT, 'Penerimaan melebihi sisa pesanan atau item tidak sesuai pembelian') END;
END;

CREATE TRIGGER trg_purchase_receipt_items_apply
AFTER INSERT ON purchase_receipt_items
BEGIN
  UPDATE purchase_items
  SET received_quantity_milli = received_quantity_milli + NEW.quantity_milli
  WHERE tenant_id = NEW.tenant_id AND id = NEW.purchase_item_id;

  INSERT INTO stock_movements (
    id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
    quantity_milli, unit_cost, reference_type, reference_id, note, created_by, created_at
  )
  SELECT
    'receipt-' || NEW.id, p.tenant_id, p.branch_id, p.warehouse_id, pi.variant_id,
    'purchase_receipt', NEW.quantity_milli, NEW.unit_cost, 'purchase_receipt', r.id,
    'Penerimaan PO ' || p.po_number, r.received_by, r.received_at
  FROM purchase_receipts r
  JOIN purchases p ON p.tenant_id = r.tenant_id AND p.id = r.purchase_id
  JOIN purchase_items pi ON pi.tenant_id = NEW.tenant_id AND pi.id = NEW.purchase_item_id
  WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.receipt_id;

  UPDATE purchases
  SET status = CASE WHEN NOT EXISTS (
      SELECT 1 FROM purchase_items pi
      WHERE pi.tenant_id = purchases.tenant_id
        AND pi.purchase_id = purchases.id
        AND pi.received_quantity_milli < pi.quantity_milli
    ) THEN 'received' ELSE 'partially_received' END,
    received_at = CASE WHEN NOT EXISTS (
      SELECT 1 FROM purchase_items pi
      WHERE pi.tenant_id = purchases.tenant_id
        AND pi.purchase_id = purchases.id
        AND pi.received_quantity_milli < pi.quantity_milli
    ) THEN (SELECT received_at FROM purchase_receipts WHERE id = NEW.receipt_id)
      ELSE received_at END,
    received_by = CASE WHEN NOT EXISTS (
      SELECT 1 FROM purchase_items pi
      WHERE pi.tenant_id = purchases.tenant_id
        AND pi.purchase_id = purchases.id
        AND pi.received_quantity_milli < pi.quantity_milli
    ) THEN (SELECT received_by FROM purchase_receipts WHERE id = NEW.receipt_id)
      ELSE received_by END
  WHERE tenant_id = NEW.tenant_id
    AND id = (SELECT purchase_id FROM purchase_receipts WHERE id = NEW.receipt_id);
END;

CREATE TABLE purchase_payments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  purchase_id TEXT NOT NULL,
  payment_method_id TEXT,
  client_tx_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  paid_at TEXT NOT NULL,
  reference TEXT,
  created_by TEXT,
  UNIQUE (tenant_id, client_tx_id),
  FOREIGN KEY (tenant_id, purchase_id) REFERENCES purchases(tenant_id, id),
  FOREIGN KEY (tenant_id, payment_method_id) REFERENCES payment_methods(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_purchase_payments_purchase ON purchase_payments(tenant_id, purchase_id, paid_at);

CREATE TRIGGER trg_purchase_payments_validate
BEFORE INSERT ON purchase_payments
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM purchases p
    JOIN payment_methods pm ON pm.tenant_id = p.tenant_id
      AND pm.id = NEW.payment_method_id AND pm.is_active = 1 AND pm.type <> 'credit'
    WHERE p.tenant_id = NEW.tenant_id AND p.id = NEW.purchase_id
      AND p.status NOT IN ('draft', 'canceled')
      AND p.paid_amount + NEW.amount + p.returned_amount <= p.grand_total
  ) THEN RAISE(ABORT, 'Pembayaran supplier tidak valid atau melebihi sisa tagihan') END;
END;
CREATE TRIGGER trg_purchase_payments_apply
AFTER INSERT ON purchase_payments
BEGIN
  UPDATE purchases
  SET paid_amount = paid_amount + NEW.amount,
      payment_status = CASE
        WHEN paid_amount + NEW.amount + returned_amount >= grand_total THEN 'paid'
        WHEN paid_amount + NEW.amount > 0 THEN 'partial'
        ELSE 'unpaid' END,
      updated_at = NEW.paid_at
  WHERE tenant_id = NEW.tenant_id AND id = NEW.purchase_id;
END;

CREATE TABLE purchase_returns (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  purchase_id TEXT NOT NULL,
  client_tx_id TEXT NOT NULL,
  return_number TEXT NOT NULL,
  warehouse_id TEXT NOT NULL,
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  reason TEXT NOT NULL CHECK (length(reason) BETWEEN 3 AND 500),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, client_tx_id),
  UNIQUE (tenant_id, return_number),
  FOREIGN KEY (tenant_id, purchase_id) REFERENCES purchases(tenant_id, id),
  FOREIGN KEY (tenant_id, warehouse_id) REFERENCES warehouses(tenant_id, id),
  FOREIGN KEY (created_by) REFERENCES profiles(id)
) STRICT;
CREATE INDEX idx_purchase_returns_purchase ON purchase_returns(tenant_id, purchase_id, created_at);

CREATE TRIGGER trg_purchase_returns_validate
BEFORE INSERT ON purchase_returns
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1 FROM purchases p
    JOIN warehouses w ON w.tenant_id = p.tenant_id
      AND w.id = NEW.warehouse_id AND w.branch_id = p.branch_id
    WHERE p.tenant_id = NEW.tenant_id AND p.id = NEW.purchase_id
      AND p.status IN ('partially_received', 'received')
  ) THEN RAISE(ABORT, 'Retur harus terkait pembelian diterima dan gudang cabang yang sama') END;
END;

CREATE TABLE purchase_return_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  purchase_return_id TEXT NOT NULL,
  purchase_item_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  quantity_milli INTEGER NOT NULL CHECK (quantity_milli > 0),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  FOREIGN KEY (tenant_id, purchase_return_id) REFERENCES purchase_returns(tenant_id, id),
  FOREIGN KEY (tenant_id, purchase_item_id) REFERENCES purchase_items(tenant_id, id),
  FOREIGN KEY (tenant_id, variant_id) REFERENCES product_variants(tenant_id, id)
) STRICT;
CREATE INDEX idx_purchase_return_items_return ON purchase_return_items(purchase_return_id);
CREATE INDEX idx_purchase_return_items_item ON purchase_return_items(purchase_item_id);

CREATE TRIGGER trg_purchase_return_items_validate
BEFORE INSERT ON purchase_return_items
BEGIN
  SELECT CASE WHEN NOT EXISTS (
    SELECT 1
    FROM purchase_returns r
    JOIN purchases p ON p.tenant_id = r.tenant_id AND p.id = r.purchase_id
    JOIN purchase_items pi ON pi.tenant_id = r.tenant_id
      AND pi.purchase_id = r.purchase_id AND pi.id = NEW.purchase_item_id
      AND pi.variant_id = NEW.variant_id
    WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.purchase_return_id
      AND p.status IN ('partially_received', 'received')
      AND pi.received_quantity_milli >= NEW.quantity_milli + (
        SELECT COALESCE(SUM(pri.quantity_milli), 0)
        FROM purchase_return_items pri
        JOIN purchase_returns pr ON pr.tenant_id = pri.tenant_id
          AND pr.id = pri.purchase_return_id
        WHERE pri.tenant_id = NEW.tenant_id AND pri.purchase_item_id = pi.id
      )
      AND COALESCE((
        SELECT SUM(pri.amount) FROM purchase_return_items pri
        WHERE pri.tenant_id = NEW.tenant_id AND pri.purchase_return_id = NEW.purchase_return_id
      ), 0) + NEW.amount <= (
        SELECT total_amount FROM purchase_returns
        WHERE tenant_id = NEW.tenant_id AND id = NEW.purchase_return_id
      )
      AND EXISTS (
        SELECT 1 FROM stock_balances sb
        JOIN purchase_returns rr ON rr.tenant_id = sb.tenant_id
          AND rr.warehouse_id = sb.warehouse_id
        WHERE rr.tenant_id = NEW.tenant_id AND rr.id = NEW.purchase_return_id
          AND sb.variant_id = NEW.variant_id AND sb.quantity_milli >= NEW.quantity_milli
      )
  ) THEN RAISE(ABORT, 'Retur melebihi barang diterima, stok fisik, atau item bukan dari pembelian ini') END;
END;

CREATE TRIGGER trg_purchase_return_items_apply
AFTER INSERT ON purchase_return_items
BEGIN
  INSERT INTO stock_movements (
    id, tenant_id, branch_id, warehouse_id, variant_id, movement_type,
    quantity_milli, unit_cost, reference_type, reference_id, note, created_by, created_at
  )
  SELECT
    'purchase-return-' || NEW.id, r.tenant_id, p.branch_id, r.warehouse_id,
    NEW.variant_id, 'purchase_return', -NEW.quantity_milli, pi.unit_cost,
    'purchase_return', r.id, r.reason, r.created_by, r.created_at
  FROM purchase_returns r
  JOIN purchases p ON p.tenant_id = r.tenant_id AND p.id = r.purchase_id
  JOIN purchase_items pi ON pi.tenant_id = NEW.tenant_id AND pi.id = NEW.purchase_item_id
  WHERE r.tenant_id = NEW.tenant_id AND r.id = NEW.purchase_return_id;

  UPDATE purchases
  SET returned_amount = returned_amount + NEW.amount,
      payment_status = CASE
        WHEN paid_amount + returned_amount + NEW.amount >= grand_total THEN 'paid'
        WHEN paid_amount > 0 THEN 'partial'
        ELSE 'unpaid' END,
      updated_at = (SELECT created_at FROM purchase_returns WHERE id = NEW.purchase_return_id)
  WHERE tenant_id = NEW.tenant_id
    AND id = (SELECT purchase_id FROM purchase_returns WHERE id = NEW.purchase_return_id);
END;

CREATE TRIGGER trg_purchase_receipts_immutable_update
BEFORE UPDATE ON purchase_receipts BEGIN
  SELECT RAISE(ABORT, 'Penerimaan pembelian bersifat append-only');
END;
CREATE TRIGGER trg_purchase_receipts_immutable_delete
BEFORE DELETE ON purchase_receipts BEGIN
  SELECT RAISE(ABORT, 'Penerimaan pembelian bersifat append-only; tidak dapat dihapus');
END;
CREATE TRIGGER trg_purchase_receipt_items_immutable_update
BEFORE UPDATE ON purchase_receipt_items BEGIN
  SELECT RAISE(ABORT, 'Detail penerimaan bersifat append-only');
END;
CREATE TRIGGER trg_purchase_receipt_items_immutable_delete
BEFORE DELETE ON purchase_receipt_items BEGIN
  SELECT RAISE(ABORT, 'Detail penerimaan tidak dapat dihapus');
END;
CREATE TRIGGER trg_purchase_payments_immutable_update
BEFORE UPDATE ON purchase_payments BEGIN
  SELECT RAISE(ABORT, 'Pembayaran supplier bersifat append-only');
END;
CREATE TRIGGER trg_purchase_payments_immutable_delete
BEFORE DELETE ON purchase_payments BEGIN
  SELECT RAISE(ABORT, 'Pembayaran supplier bersifat append-only; tidak dapat dihapus');
END;
CREATE TRIGGER trg_purchase_returns_immutable_update
BEFORE UPDATE ON purchase_returns BEGIN
  SELECT RAISE(ABORT, 'Retur pembelian bersifat append-only');
END;
CREATE TRIGGER trg_purchase_returns_immutable_delete
BEFORE DELETE ON purchase_returns BEGIN
  SELECT RAISE(ABORT, 'Retur pembelian tidak dapat dihapus');
END;
CREATE TRIGGER trg_purchase_return_items_immutable_update
BEFORE UPDATE ON purchase_return_items BEGIN
  SELECT RAISE(ABORT, 'Detail retur pembelian bersifat append-only');
END;
CREATE TRIGGER trg_purchase_return_items_immutable_delete
BEFORE DELETE ON purchase_return_items BEGIN
  SELECT RAISE(ABORT, 'Detail retur pembelian tidak dapat dihapus');
END;

CREATE TRIGGER trg_purchase_items_guard_update
BEFORE UPDATE ON purchase_items
WHEN
  NEW.id IS NOT OLD.id
  OR NEW.tenant_id IS NOT OLD.tenant_id
  OR NEW.purchase_id IS NOT OLD.purchase_id
  OR NEW.variant_id IS NOT OLD.variant_id
  OR NEW.quantity_milli IS NOT OLD.quantity_milli
  OR NEW.unit_cost IS NOT OLD.unit_cost
  OR NEW.discount_amount IS NOT OLD.discount_amount
  OR NEW.line_total IS NOT OLD.line_total
BEGIN
  SELECT RAISE(ABORT, 'Detail pesanan hanya dapat diubah sebelum penerimaan');
END;
CREATE TRIGGER trg_purchase_items_guard_delete
BEFORE DELETE ON purchase_items
WHEN EXISTS (
  SELECT 1 FROM purchases p WHERE p.tenant_id = OLD.tenant_id
    AND p.id = OLD.purchase_id AND p.status NOT IN ('draft', 'ordered')
)
BEGIN
  SELECT RAISE(ABORT, 'Item pembelian yang sudah diterima tidak dapat dihapus');
END;

CREATE TRIGGER trg_purchases_guard_update
BEFORE UPDATE ON purchases
WHEN
  (OLD.status IN ('partially_received', 'received', 'canceled') AND (
    NEW.supplier_id IS NOT OLD.supplier_id
    OR NEW.branch_id IS NOT OLD.branch_id
    OR NEW.warehouse_id IS NOT OLD.warehouse_id
    OR NEW.po_number IS NOT OLD.po_number
    OR NEW.grand_total IS NOT OLD.grand_total
    OR NEW.client_tx_id IS NOT OLD.client_tx_id
  ))
  OR NEW.paid_amount < OLD.paid_amount
  OR NEW.returned_amount < OLD.returned_amount
BEGIN
  SELECT RAISE(ABORT, 'Identitas dan saldo pembelian tidak dapat dikurangi atau diubah');
END;
CREATE TRIGGER trg_purchases_no_delete
BEFORE DELETE ON purchases
WHEN OLD.status <> 'draft'
BEGIN
  SELECT RAISE(ABORT, 'Pembelian yang sudah dipesan tidak dapat dihapus; gunakan pembatalan');
END;

CREATE TRIGGER trg_stock_movements_purchase_return_guard
BEFORE INSERT ON stock_movements
WHEN NEW.movement_type = 'purchase_return'
BEGIN
  SELECT CASE WHEN NEW.quantity_milli >= 0
    THEN RAISE(ABORT, 'Retur pembelian harus mengurangi stok') END;
END;
