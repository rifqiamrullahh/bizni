-- =====================================================================
-- KasirPro — 0010 Permission catalogue & default role templates
-- (reference data required by the application, not demo data)
-- =====================================================================

insert into public.permissions (code, module, description) values
  ('dashboard.view',    'dashboard',   'Melihat dashboard'),
  ('pos.access',        'pos',         'Mengakses halaman kasir'),
  ('sales.create',      'sales',       'Membuat transaksi penjualan'),
  ('sales.view',        'sales',       'Melihat riwayat penjualan'),
  ('sales.discount',    'sales',       'Memberi diskon melebihi batas kasir'),
  ('sales.void',        'sales',       'Membatalkan transaksi'),
  ('sales.return',      'sales',       'Memproses retur penjualan'),
  ('sales.credit',      'sales',       'Membuat penjualan tempo'),
  ('products.view',     'products',    'Melihat produk'),
  ('products.manage',   'products',    'Mengelola produk, kategori, merek'),
  ('inventory.view',    'inventory',   'Melihat stok & pergerakan stok'),
  ('inventory.manage',  'inventory',   'Mengelola stok, opname, transfer'),
  ('purchases.view',    'purchases',   'Melihat pembelian & supplier'),
  ('purchases.manage',  'purchases',   'Mengelola pembelian & supplier'),
  ('customers.create',  'customers',   'Menambah pelanggan dari kasir'),
  ('customers.manage',  'customers',   'Mengelola data pelanggan'),
  ('loyalty.manage',    'loyalty',     'Mengatur program loyalty & member'),
  ('receivables.view',  'receivables', 'Melihat piutang'),
  ('receivables.manage','receivables', 'Menerima pembayaran piutang'),
  ('cash.manage',       'cash',        'Mengelola sesi kas semua kasir'),
  ('reports.view',      'reports',     'Melihat laporan'),
  ('branches.manage',   'branches',    'Mengelola cabang & gudang'),
  ('users.manage',      'users',       'Mengundang & mengelola karyawan'),
  ('roles.manage',      'users',       'Mengatur role & hak akses'),
  ('settings.manage',   'settings',    'Mengatur toko, pajak, nota'),
  ('audit.view',        'settings',    'Melihat audit log')
on conflict (code) do update set module = excluded.module, description = excluded.description;

-- Default role templates, copied into every new tenant by create_tenant().
create table app.role_templates (
  code text primary key,
  name text not null,
  description text not null,
  is_owner boolean not null default false,
  permissions text[] not null default '{}'
);

insert into app.role_templates (code, name, description, is_owner, permissions) values
  ('owner', 'Owner', 'Pemilik usaha, akses penuh', true, '{}'),
  ('admin', 'Admin', 'Administrator toko', false, array[
    'dashboard.view','pos.access','sales.create','sales.view','sales.discount','sales.void','sales.return','sales.credit',
    'products.view','products.manage','inventory.view','inventory.manage','purchases.view','purchases.manage',
    'customers.create','customers.manage','loyalty.manage','receivables.view','receivables.manage','cash.manage',
    'reports.view','branches.manage','users.manage','settings.manage','audit.view']),
  ('manager', 'Manager', 'Kepala toko / cabang', false, array[
    'dashboard.view','pos.access','sales.create','sales.view','sales.discount','sales.void','sales.return','sales.credit',
    'products.view','products.manage','inventory.view','inventory.manage','purchases.view','purchases.manage',
    'customers.create','customers.manage','receivables.view','receivables.manage','cash.manage','reports.view']),
  ('cashier', 'Kasir', 'Melayani transaksi penjualan', false, array[
    'pos.access','sales.create','sales.view','products.view','customers.create','receivables.view']),
  ('warehouse_staff', 'Staf Gudang', 'Mengelola stok dan penerimaan barang', false, array[
    'products.view','inventory.view','inventory.manage','purchases.view']);
