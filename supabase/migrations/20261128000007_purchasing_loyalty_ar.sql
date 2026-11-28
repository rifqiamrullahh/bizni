-- =====================================================================
-- KasirPro — 0007 Purchasing, Loyalty, Receivables
-- =====================================================================

-- ------------------------------ Purchasing ---------------------------
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  contact_name text,
  phone text,
  email text,
  address text,
  payment_term_days integer not null default 0 check (payment_term_days between 0 and 365),
  note text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id)
);
create trigger trg_suppliers_updated before update on public.suppliers
  for each row execute function app.touch_updated_at();

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  supplier_id uuid not null,
  branch_id uuid not null,
  warehouse_id uuid not null,
  po_number text not null,
  supplier_invoice_number text,
  status text not null default 'draft' check (status in ('draft', 'ordered', 'partially_received', 'received', 'canceled')),
  order_date date not null default current_date,
  due_date date,
  subtotal bigint not null default 0 check (subtotal >= 0),
  discount_amount bigint not null default 0 check (discount_amount >= 0),
  additional_cost bigint not null default 0 check (additional_cost >= 0),
  tax_amount bigint not null default 0 check (tax_amount >= 0),
  grand_total bigint not null default 0 check (grand_total >= 0),
  paid_amount bigint not null default 0 check (paid_amount >= 0),
  payment_status public.payment_status not null default 'unpaid',
  note text,
  created_by uuid references public.profiles (id),
  received_at timestamptz,
  received_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, po_number),
  foreign key (tenant_id, supplier_id) references public.suppliers (tenant_id, id),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id),
  foreign key (tenant_id, warehouse_id) references public.warehouses (tenant_id, id),
  check (paid_amount <= grand_total)
);
create index idx_purchases_tenant_date on public.purchases (tenant_id, order_date desc);
create trigger trg_purchases_updated before update on public.purchases
  for each row execute function app.touch_updated_at();

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  purchase_id uuid not null,
  variant_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  received_quantity numeric(14,3) not null default 0 check (received_quantity >= 0),
  unit_cost bigint not null check (unit_cost >= 0),
  discount_amount bigint not null default 0 check (discount_amount >= 0),
  line_total bigint not null check (line_total >= 0),
  unique (tenant_id, id),
  foreign key (tenant_id, purchase_id) references public.purchases (tenant_id, id) on delete cascade,
  foreign key (tenant_id, variant_id) references public.product_variants (tenant_id, id),
  check (received_quantity <= quantity)
);

create table public.purchase_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  purchase_id uuid not null,
  payment_method_id uuid,
  amount bigint not null check (amount > 0),
  paid_at timestamptz not null default now(),
  reference text,
  created_by uuid references public.profiles (id),
  foreign key (tenant_id, purchase_id) references public.purchases (tenant_id, id),
  foreign key (tenant_id, payment_method_id) references public.payment_methods (tenant_id, id)
);
create trigger trg_purchase_payments_immutable before update or delete on public.purchase_payments
  for each row execute function app.forbid_mutation();

create table public.purchase_returns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  purchase_id uuid not null,
  return_number text not null,
  warehouse_id uuid not null,
  total_amount bigint not null check (total_amount >= 0),
  reason text not null,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, return_number),
  foreign key (tenant_id, purchase_id) references public.purchases (tenant_id, id),
  foreign key (tenant_id, warehouse_id) references public.warehouses (tenant_id, id)
);

create table public.purchase_return_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  purchase_return_id uuid not null,
  purchase_item_id uuid not null,
  variant_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  amount bigint not null check (amount >= 0),
  foreign key (tenant_id, purchase_return_id) references public.purchase_returns (tenant_id, id) on delete cascade,
  foreign key (tenant_id, purchase_item_id) references public.purchase_items (tenant_id, id),
  foreign key (tenant_id, variant_id) references public.product_variants (tenant_id, id)
);

-- ------------------------------ Loyalty ------------------------------
create table public.loyalty_rules (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  is_active boolean not null default false,
  spend_per_point bigint not null default 10000 check (spend_per_point > 0),  -- Rp per 1 point
  point_value bigint not null default 100 check (point_value >= 0),          -- Rp value of 1 point on redemption
  min_redeem_points integer not null default 0 check (min_redeem_points >= 0),
  max_redeem_bp integer not null default 5000 check (max_redeem_bp between 0 and 10000), -- max % of bill
  expiry_days integer check (expiry_days is null or expiry_days > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id)
);
create trigger trg_loyalty_rules_updated before update on public.loyalty_rules
  for each row execute function app.touch_updated_at();

create table public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  customer_id uuid not null,
  type text not null check (type in ('earn', 'redeem', 'expire', 'adjust', 'reverse')),
  points bigint not null check (points <> 0),
  balance_after bigint not null,
  sale_id uuid,
  expires_at timestamptz,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id)
);
create index idx_loyalty_tx_customer on public.loyalty_transactions (customer_id, created_at desc);
create trigger trg_loyalty_tx_immutable before update or delete on public.loyalty_transactions
  for each row execute function app.forbid_mutation();

create table public.loyalty_redemptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  customer_id uuid not null,
  sale_id uuid,
  loyalty_transaction_id uuid not null,
  points bigint not null check (points > 0),
  value_amount bigint not null check (value_amount >= 0),
  created_at timestamptz not null default now(),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id),
  foreign key (tenant_id, loyalty_transaction_id) references public.loyalty_transactions (tenant_id, id)
);

-- ------------------------------ Receivables --------------------------
create table public.receivables (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  customer_id uuid not null,
  sale_id uuid not null,
  branch_id uuid not null,
  original_amount bigint not null check (original_amount > 0),
  paid_amount bigint not null default 0 check (paid_amount >= 0),
  balance bigint generated always as (original_amount - paid_amount) stored,
  status public.receivable_status not null default 'open',
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, sale_id),
  foreign key (tenant_id, customer_id) references public.customers (tenant_id, id),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id),
  check (paid_amount <= original_amount)   -- no overpayment
);
create index idx_receivables_open on public.receivables (tenant_id, due_date) where status in ('open', 'partial');
create trigger trg_receivables_updated before update on public.receivables
  for each row execute function app.touch_updated_at();

create table public.receivable_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  receivable_id uuid not null,
  payment_method_id uuid not null,
  amount bigint not null check (amount > 0),
  reference text,
  client_tx_id uuid not null,
  paid_at timestamptz not null default now(),
  created_by uuid not null references public.profiles (id),
  unique (tenant_id, client_tx_id),
  foreign key (tenant_id, receivable_id) references public.receivables (tenant_id, id),
  foreign key (tenant_id, payment_method_id) references public.payment_methods (tenant_id, id)
);
create trigger trg_receivable_payments_immutable before update or delete on public.receivable_payments
  for each row execute function app.forbid_mutation();

create table public.receivable_reminders (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  receivable_id uuid not null,
  channel text not null check (channel in ('whatsapp', 'email', 'manual')),
  message text not null,
  sent_at timestamptz not null default now(),
  sent_by uuid references public.profiles (id),
  foreign key (tenant_id, receivable_id) references public.receivables (tenant_id, id) on delete cascade
);
