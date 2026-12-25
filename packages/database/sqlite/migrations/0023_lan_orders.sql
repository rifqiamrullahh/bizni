-- Preserve the request after the suspended cart is consumed or discarded.
CREATE TABLE lan_orders (
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  cart_id TEXT NOT NULL UNIQUE,
  request_json TEXT NOT NULL CHECK(json_valid(request_json)),
  label TEXT NOT NULL,
  sale_id TEXT UNIQUE,
  PRIMARY KEY(tenant_id, branch_id, order_id),
  FOREIGN KEY(tenant_id,branch_id) REFERENCES branches(tenant_id,id),
  FOREIGN KEY(tenant_id,sale_id) REFERENCES sales(tenant_id,id)
) STRICT;
