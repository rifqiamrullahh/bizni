-- Bizni SQLite — 0011 customer view permission
-- Additive permission catalogue update for existing offline installations.
INSERT INTO permissions(code, module, description)
VALUES ('customers.view', 'customers', 'Melihat data pelanggan')
ON CONFLICT(code) DO NOTHING;
