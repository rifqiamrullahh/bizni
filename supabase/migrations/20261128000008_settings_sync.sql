-- =====================================================================
-- KasirPro — 0008 Store settings, receipt templates, offline sync
-- =====================================================================

create table public.store_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  store_name text not null check (char_length(store_name) between 1 and 120),
  logo_path text,
  address text,
  whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9+]{6,20}$'),
  email text,
  social_links jsonb not null default '{}'::jsonb,
  currency text not null default 'IDR' check (currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Jakarta',
  tax_enabled boolean not null default false,
  tax_rate_bp integer not null default 1100 check (tax_rate_bp between 0 and 10000),
  tax_inclusive boolean not null default false,
  tax_label text not null default 'PPN',
  receipt_paper text not null default '58' check (receipt_paper in ('58', '80')),
  barcode_format public.barcode_format not null default 'CODE128',
  barcode_prefix text not null default '20' check (barcode_prefix ~ '^[0-9]{0,6}$'),
  invoice_prefix text not null default 'INV' check (invoice_prefix ~ '^[A-Z0-9-]{1,10}$'),
  invoice_reset text not null default 'daily' check (invoice_reset in ('daily', 'monthly', 'yearly', 'never')),
  max_cashier_discount_bp integer not null default 1000 check (max_cashier_discount_bp between 0 and 10000),
  allow_negative_stock boolean not null default false,
  allow_credit_sales boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_store_settings_updated before update on public.store_settings
  for each row execute function app.touch_updated_at();
create trigger trg_audit_store_settings after insert or update on public.store_settings
  for each row execute function app.audit_row_change();

create table public.receipt_templates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null,
  paper_width text not null default '58' check (paper_width in ('58', '80')),
  show_logo boolean not null default true,
  show_address boolean not null default true,
  show_whatsapp boolean not null default true,
  show_cashier boolean not null default true,
  show_customer boolean not null default true,
  show_sku boolean not null default false,
  header_text text check (header_text is null or char_length(header_text) <= 300),
  footer_text text check (footer_text is null or char_length(footer_text) <= 300),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index uq_receipt_templates_default on public.receipt_templates (tenant_id) where is_default;
create trigger trg_receipt_templates_updated before update on public.receipt_templates
  for each row execute function app.touch_updated_at();

create table public.sync_devices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  branch_id uuid not null,
  device_id text not null check (char_length(device_id) between 8 and 64),
  label text,
  user_id uuid references public.profiles (id),
  user_agent text,
  last_seen_at timestamptz not null default now(),
  last_sync_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, device_id),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id)
);

create table public.sync_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  device_id text not null,
  client_event_id uuid not null,
  event_type text not null,
  status public.sync_event_status not null,
  entity_id uuid,
  error text,
  payload jsonb,
  created_at timestamptz not null default now(),
  unique (tenant_id, client_event_id, status)
);
create index idx_sync_events_tenant on public.sync_events (tenant_id, created_at desc);
create index idx_sync_events_conflict on public.sync_events (tenant_id) where status = 'conflict';
