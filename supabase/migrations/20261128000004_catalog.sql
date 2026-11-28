-- =====================================================================
-- KasirPro — 0004 Catalog
-- categories, brands, units, products, product_variants,
-- product_barcodes, branch_products
-- Every product has >= 1 variant. Simple products have one default
-- variant. Prices & stock are tracked per VARIANT.
-- =====================================================================

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  parent_id uuid,
  name text not null check (char_length(name) between 1 and 80),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, parent_id) references public.categories (tenant_id, id)
);
create unique index uq_categories_name on public.categories (tenant_id, lower(name)) where deleted_at is null;
create trigger trg_categories_updated before update on public.categories
  for each row execute function app.touch_updated_at();

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index uq_brands_name on public.brands (tenant_id, lower(name)) where deleted_at is null;
create trigger trg_brands_updated before update on public.brands
  for each row execute function app.touch_updated_at();

create table public.units (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  allow_decimal boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index uq_units_name on public.units (tenant_id, lower(name));
create trigger trg_units_updated before update on public.units
  for each row execute function app.touch_updated_at();

create table public.products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  description text check (description is null or char_length(description) <= 4000),
  category_id uuid,
  brand_id uuid,
  unit_id uuid,
  image_path text,
  has_variants boolean not null default false,
  track_stock boolean not null default true,
  status public.record_status not null default 'active',
  deleted_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, category_id) references public.categories (tenant_id, id),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id),
  foreign key (tenant_id, unit_id) references public.units (tenant_id, id)
);
create index idx_products_tenant_active on public.products (tenant_id, status) where deleted_at is null;
create index idx_products_name_search on public.products using gin (to_tsvector('simple', name));
create trigger trg_products_updated before update on public.products
  for each row execute function app.touch_updated_at();

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  product_id uuid not null,
  sku text not null check (sku ~ '^[A-Za-z0-9._/-]{1,64}$'),
  name text not null default '' check (char_length(name) <= 120), -- e.g. "L / Merah"
  attributes jsonb not null default '{}'::jsonb,                  -- {"ukuran":"L","warna":"Merah"}
  cost_price bigint not null default 0 check (cost_price >= 0),
  sell_price bigint not null check (sell_price >= 0),
  wholesale_price bigint check (wholesale_price is null or wholesale_price >= 0),
  wholesale_min_qty numeric(14,3) check (wholesale_min_qty is null or wholesale_min_qty > 0),
  member_price bigint check (member_price is null or member_price >= 0),
  min_stock numeric(14,3) not null default 0 check (min_stock >= 0),
  is_default boolean not null default false,
  status public.record_status not null default 'active',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, product_id) references public.products (tenant_id, id) on delete cascade,
  check ((wholesale_price is null) = (wholesale_min_qty is null))
);
create unique index uq_variants_sku on public.product_variants (tenant_id, lower(sku)) where deleted_at is null;
create index idx_variants_product on public.product_variants (product_id) where deleted_at is null;
create trigger trg_variants_updated before update on public.product_variants
  for each row execute function app.touch_updated_at();

create table public.product_barcodes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  variant_id uuid not null,
  barcode text not null check (barcode ~ '^[A-Za-z0-9 .$/+%-]{1,64}$'),
  format public.barcode_format not null default 'CODE128',
  is_primary boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, barcode),
  foreign key (tenant_id, variant_id) references public.product_variants (tenant_id, id) on delete cascade
);
create index idx_barcodes_variant on public.product_barcodes (variant_id);
create unique index uq_barcodes_primary on public.product_barcodes (variant_id) where is_primary;

-- Optional per-branch price override / availability.
create table public.branch_products (
  tenant_id uuid not null,
  branch_id uuid not null,
  variant_id uuid not null,
  sell_price bigint check (sell_price is null or sell_price >= 0),
  is_available boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (branch_id, variant_id),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id) on delete cascade,
  foreign key (tenant_id, variant_id) references public.product_variants (tenant_id, id) on delete cascade
);
create index idx_branch_products_tenant on public.branch_products (tenant_id);
create trigger trg_branch_products_updated before update on public.branch_products
  for each row execute function app.touch_updated_at();

create trigger trg_audit_products after insert or update or delete on public.products
  for each row execute function app.audit_row_change();
create trigger trg_audit_variants after insert or update or delete on public.product_variants
  for each row execute function app.audit_row_change();
