-- =====================================================================
-- KasirPro — 0006 Customers & Sales
-- memberships, customers, payment_methods, cash_sessions, cash_movements,
-- sales, sale_items, sale_payments, sale_discounts, sale_returns,
-- sale_return_items, held_sales, idempotency_keys, invoice_sequences
-- =====================================================================

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null,                        -- Silver / Gold / Platinum
  min_total_spent bigint not null default 0 check (min_total_spent >= 0),
  discount_bp integer not null default 0 check (discount_bp between 0 and 10000),
  point_multiplier_bp integer not null default 10000 check (point_multiplier_bp between 0 and 100000),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index uq_memberships_name on public.memberships (tenant_id, lower(name));
create trigger trg_memberships_updated before update on public.memberships
  for each row execute function app.touch_updated_at();

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9+]{6,20}$'),
  email text,
  address text,
  member_number text,
  membership_id uuid,
  is_member boolean not null default false,
  points_balance bigint not null default 0,
  total_spent bigint not null default 0 check (total_spent >= 0),
  credit_limit bigint check (credit_limit is null or credit_limit >= 0),
  note text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, membership_id) references public.memberships (tenant_id, id)
);
create unique index uq_customers_member_no on public.customers (tenant_id, member_number) where member_number is not null and deleted_at is null;
create unique index uq_customers_whatsapp on public.customers (tenant_id, whatsapp) where whatsapp is not null and deleted_at is null;
create index idx_customers_name on public.customers (tenant_id, lower(name)) where deleted_at is null;
create trigger trg_customers_updated before update on public.customers
  for each row execute function app.touch_updated_at();

create table public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  type public.payment_type not null,
  name text not null,                 -- "Tunai", "BCA Transfer", "QRIS", "GoPay"
  account_info text,                  -- shown on receipt / for staff
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index uq_payment_methods_name on public.payment_methods (tenant_id, lower(name));
create trigger trg_payment_methods_updated before update on public.payment_methods
  for each row execute function app.touch_updated_at();

create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  branch_id uuid not null,
  cashier_id uuid not null references public.profiles (id),
  opened_at timestamptz not null default now(),
  opening_cash bigint not null default 0 check (opening_cash >= 0),
  closed_at timestamptz,
  expected_cash bigint,
  counted_cash bigint check (counted_cash is null or counted_cash >= 0),
  note text,
  unique (tenant_id, id),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id)
);
create unique index uq_cash_sessions_open on public.cash_sessions (branch_id, cashier_id) where closed_at is null;

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  cash_session_id uuid not null,
  type text not null check (type in ('cash_in', 'cash_out', 'expense')),
  amount bigint not null check (amount > 0),
  reason text not null,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  foreign key (tenant_id, cash_session_id) references public.cash_sessions (tenant_id, id)
);
create trigger trg_cash_movements_immutable before update or delete on public.cash_movements
  for each row execute function app.forbid_mutation();

-- Per-branch, per-day invoice counter (row-locked increment).
create table public.invoice_sequences (
  tenant_id uuid not null,
  branch_id uuid not null,
  doc_type text not null default 'sale',
  period date not null,
  last_value integer not null default 0,
  primary key (branch_id, doc_type, period),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id) on delete cascade
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  client_tx_id uuid not null,              -- idempotency UUID generated on device
  invoice_number text not null,
  branch_id uuid not null,
  warehouse_id uuid not null,
  cashier_id uuid not null references public.profiles (id),
  customer_id uuid,
  cash_session_id uuid,
  status public.sale_status not null default 'completed',
  payment_status public.payment_status not null,
  price_tier text not null default 'retail' check (price_tier in ('retail', 'member', 'wholesale')),
  subtotal bigint not null check (subtotal >= 0),               -- sum(line gross)
  item_discount_total bigint not null default 0 check (item_discount_total >= 0),
  transaction_discount bigint not null default 0 check (transaction_discount >= 0),
  taxable_amount bigint not null check (taxable_amount >= 0),
  tax_rate_bp integer not null default 0 check (tax_rate_bp between 0 and 10000),
  tax_inclusive boolean not null default false,
  tax_amount bigint not null default 0 check (tax_amount >= 0),
  shipping_fee bigint not null default 0 check (shipping_fee >= 0),
  grand_total bigint not null check (grand_total >= 0),
  paid_amount bigint not null default 0 check (paid_amount >= 0), -- applied to the bill (excludes change)
  tendered_amount bigint not null default 0 check (tendered_amount >= 0),
  change_amount bigint not null default 0 check (change_amount >= 0),
  due_amount bigint not null default 0 check (due_amount >= 0),
  due_date date,
  total_cost bigint not null default 0 check (total_cost >= 0),
  note text check (note is null or char_length(note) <= 500),
  source text not null default 'online' check (source in ('online', 'offline')),
  device_id text,
  client_created_at timestamptz,
  needs_review boolean not null default false,
  review_reason text,
  voided_at timestamptz,
  voided_by uuid references public.profiles (id),
  void_reason text,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, client_tx_id),
  unique (tenant_id, invoice_number),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id),
  foreign key (tenant_id, warehouse_id) references public.warehouses (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id),
  foreign key (tenant_id, cash_session_id) references public.cash_sessions (tenant_id, id),
  check (grand_total = taxable_amount + (case when tax_inclusive then 0 else tax_amount end) + shipping_fee),
  check (paid_amount + due_amount = grand_total),
  check (due_amount = 0 or customer_id is not null)
);
create index idx_sales_tenant_date on public.sales (tenant_id, created_at desc);
create index idx_sales_branch_date on public.sales (branch_id, created_at desc);
create index idx_sales_customer on public.sales (customer_id, created_at desc) where customer_id is not null;
create index idx_sales_cashier on public.sales (tenant_id, cashier_id, created_at desc);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  sale_id uuid not null,
  variant_id uuid not null,
  product_name text not null,         -- snapshot at time of sale
  variant_name text not null default '',
  sku text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price bigint not null check (unit_price >= 0),
  price_tier text not null default 'retail',
  unit_cost bigint not null default 0 check (unit_cost >= 0),
  line_subtotal bigint not null check (line_subtotal >= 0),
  discount_amount bigint not null default 0 check (discount_amount >= 0),
  line_total bigint not null check (line_total >= 0),
  returned_quantity numeric(14,3) not null default 0 check (returned_quantity >= 0),
  unique (tenant_id, id),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id) on delete cascade,
  foreign key (tenant_id, variant_id) references public.product_variants (tenant_id, id),
  check (line_total = line_subtotal - discount_amount),
  check (returned_quantity <= quantity)
);
create index idx_sale_items_sale on public.sale_items (sale_id);
create index idx_sale_items_variant on public.sale_items (tenant_id, variant_id);

create table public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  sale_id uuid not null,
  payment_method_id uuid not null,
  type public.payment_type not null,
  amount bigint not null check (amount > 0),     -- applied amount
  tendered bigint not null check (tendered >= amount),
  reference text,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id) on delete cascade,
  foreign key (tenant_id, payment_method_id) references public.payment_methods (tenant_id, id)
);
create index idx_sale_payments_sale on public.sale_payments (sale_id);

create table public.sale_discounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  sale_id uuid not null,
  sale_item_id uuid,
  scope text not null check (scope in ('item', 'transaction', 'member')),
  kind public.discount_kind not null,
  value bigint not null check (value >= 0),   -- bp for percent, rupiah for amount
  amount bigint not null check (amount >= 0),
  reason text,
  approved_by uuid references public.profiles (id),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id) on delete cascade,
  foreign key (tenant_id, sale_item_id) references public.sale_items (tenant_id, id) on delete cascade
);
create index idx_sale_discounts_sale on public.sale_discounts (sale_id);

create table public.sale_returns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  sale_id uuid not null,
  return_number text not null,
  branch_id uuid not null,
  warehouse_id uuid not null,
  refund_amount bigint not null check (refund_amount >= 0),
  refund_method_id uuid,
  reason text not null,
  restock boolean not null default true,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, return_number),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id),
  foreign key (tenant_id, warehouse_id) references public.warehouses (tenant_id, id),
  foreign key (tenant_id, refund_method_id) references public.payment_methods (tenant_id, id)
);

create table public.sale_return_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  sale_return_id uuid not null,
  sale_item_id uuid not null,
  variant_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  refund_amount bigint not null check (refund_amount >= 0),
  foreign key (tenant_id, sale_return_id) references public.sale_returns (tenant_id, id) on delete cascade,
  foreign key (tenant_id, sale_item_id) references public.sale_items (tenant_id, id),
  foreign key (tenant_id, variant_id) references public.product_variants (tenant_id, id)
);

create table public.held_sales (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  branch_id uuid not null,
  cashier_id uuid not null references public.profiles (id),
  label text not null check (char_length(label) between 1 and 80),
  cart jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id) on delete cascade
);
create index idx_held_sales_branch on public.held_sales (branch_id, created_at desc);

create table public.idempotency_keys (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  key uuid not null,
  scope text not null,
  request_hash text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (tenant_id, scope, key)
);
create index idx_idempotency_created on public.idempotency_keys (created_at);

-- Ledger-like immutability for core sale records (status changes use void/return RPCs).
create or replace function app.guard_sale_update()
returns trigger
language plpgsql
as $$
begin
  if (new.grand_total, new.subtotal, new.tax_amount, new.invoice_number, new.client_tx_id, new.tenant_id, new.branch_id)
     is distinct from
     (old.grand_total, old.subtotal, old.tax_amount, old.invoice_number, old.client_tx_id, old.tenant_id, old.branch_id) then
    raise exception 'Nilai transaksi yang sudah selesai tidak dapat diubah';
  end if;
  return new;
end;
$$;
create trigger trg_sales_guard before update on public.sales
  for each row execute function app.guard_sale_update();
create trigger trg_sales_no_delete before delete on public.sales
  for each row execute function app.forbid_mutation();
create trigger trg_sale_payments_immutable before update or delete on public.sale_payments
  for each row execute function app.forbid_mutation();
