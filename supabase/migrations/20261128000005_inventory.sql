-- =====================================================================
-- KasirPro — 0005 Inventory (ledger-based)
-- stock_movements is the single source of truth. stock_balances is a
-- materialised projection maintained ONLY by the trigger on
-- stock_movements. Clients have no write access to either table.
-- =====================================================================

create table public.stock_balances (
  tenant_id uuid not null,
  warehouse_id uuid not null,
  variant_id uuid not null,
  quantity numeric(14,3) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (warehouse_id, variant_id),
  foreign key (tenant_id, warehouse_id) references public.warehouses (tenant_id, id),
  foreign key (tenant_id, variant_id) references public.product_variants (tenant_id, id)
);
create index idx_stock_balances_tenant on public.stock_balances (tenant_id, variant_id);

create table public.stock_movements (
  id bigint generated always as identity primary key,
  tenant_id uuid not null,
  branch_id uuid not null,
  warehouse_id uuid not null,
  variant_id uuid not null,
  movement_type public.stock_movement_type not null,
  quantity numeric(14,3) not null check (quantity <> 0), -- signed: + in / - out
  unit_cost bigint check (unit_cost is null or unit_cost >= 0),
  balance_after numeric(14,3),
  reference_type text not null,  -- 'sale', 'purchase', 'opname', 'transfer', 'adjustment', ...
  reference_id uuid not null,
  note text,
  created_by uuid,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id),
  foreign key (tenant_id, warehouse_id) references public.warehouses (tenant_id, id),
  foreign key (tenant_id, variant_id) references public.product_variants (tenant_id, id),
  check (
    (movement_type in ('initial','sale_void','sale_return','purchase_receipt','adjustment_in','transfer_in') and quantity > 0)
    or (movement_type in ('sale','purchase_return','adjustment_out','damage','transfer_out') and quantity < 0)
    or movement_type = 'opname'
  )
);
create index idx_stock_movements_variant on public.stock_movements (tenant_id, variant_id, created_at desc);
create index idx_stock_movements_ref on public.stock_movements (reference_type, reference_id);
create index idx_stock_movements_wh on public.stock_movements (warehouse_id, created_at desc);

create trigger trg_stock_movements_immutable before update or delete on public.stock_movements
  for each row execute function app.forbid_mutation();

-- Apply movement to balance atomically; records balance_after on the row.
create or replace function app.apply_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch uuid;
  v_balance numeric(14,3);
begin
  select w.branch_id into v_branch from public.warehouses w
  where w.id = new.warehouse_id and w.tenant_id = new.tenant_id;
  if v_branch is distinct from new.branch_id then
    raise exception 'Gudang tidak berada pada cabang yang dimaksud';
  end if;

  insert into public.stock_balances as sb (tenant_id, warehouse_id, variant_id, quantity, updated_at)
  values (new.tenant_id, new.warehouse_id, new.variant_id, new.quantity, now())
  on conflict (warehouse_id, variant_id)
  do update set quantity = sb.quantity + excluded.quantity, updated_at = now()
  returning quantity into v_balance;

  new.balance_after := v_balance;
  return new;
end;
$$;
-- BEFORE trigger so balance_after is stored on the movement itself.
create trigger trg_stock_movements_apply before insert on public.stock_movements
  for each row execute function app.apply_stock_movement();

-- Low stock notification after movement (below min_stock).
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade, -- null = all members w/ permission
  type text not null,
  title text not null,
  body text,
  data jsonb not null default '{}'::jsonb,
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index idx_notifications_tenant on public.notifications (tenant_id, created_at desc);
create unique index uq_notifications_dedupe on public.notifications (tenant_id, dedupe_key)
  where dedupe_key is not null and read_at is null;

create or replace function app.notify_low_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_min numeric(14,3);
  v_name text;
begin
  if new.quantity > 0 then
    return null; -- only outgoing / opname movements can cross the threshold downward
  end if;
  select pv.min_stock, p.name || case when pv.name <> '' then ' - ' || pv.name else '' end
    into v_min, v_name
  from public.product_variants pv join public.products p on p.id = pv.product_id
  where pv.id = new.variant_id;

  if new.balance_after < 0 then
    insert into public.notifications (tenant_id, type, title, body, data, dedupe_key)
    values (new.tenant_id, 'stock_negative', 'Stok negatif: ' || v_name,
            'Stok tercatat ' || new.balance_after || '. Lakukan stok opname / periksa transaksi offline.',
            jsonb_build_object('variant_id', new.variant_id, 'warehouse_id', new.warehouse_id, 'balance', new.balance_after),
            'neg:' || new.warehouse_id || ':' || new.variant_id)
    on conflict do nothing;
  elsif v_min > 0 and new.balance_after <= v_min then
    insert into public.notifications (tenant_id, type, title, body, data, dedupe_key)
    values (new.tenant_id, 'stock_low', 'Stok menipis: ' || v_name,
            'Sisa stok ' || new.balance_after || ' (minimum ' || v_min || ').',
            jsonb_build_object('variant_id', new.variant_id, 'warehouse_id', new.warehouse_id, 'balance', new.balance_after),
            'low:' || new.warehouse_id || ':' || new.variant_id)
    on conflict do nothing;
  end if;
  return null;
end;
$$;
create trigger trg_stock_movements_notify after insert on public.stock_movements
  for each row execute function app.notify_low_stock();

-- ---------------------------------------------------------------------
-- Stock opname
-- ---------------------------------------------------------------------
create table public.stock_opnames (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  branch_id uuid not null,
  warehouse_id uuid not null,
  code text not null,
  status public.document_status not null default 'draft',
  note text,
  created_by uuid references public.profiles (id),
  confirmed_by uuid references public.profiles (id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, code),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id),
  foreign key (tenant_id, warehouse_id) references public.warehouses (tenant_id, id)
);
create trigger trg_stock_opnames_updated before update on public.stock_opnames
  for each row execute function app.touch_updated_at();

create table public.stock_opname_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  opname_id uuid not null,
  variant_id uuid not null,
  system_qty numeric(14,3) not null,
  counted_qty numeric(14,3) not null check (counted_qty >= 0),
  difference numeric(14,3) generated always as (counted_qty - system_qty) stored,
  note text,
  unique (opname_id, variant_id),
  foreign key (tenant_id, opname_id) references public.stock_opnames (tenant_id, id) on delete cascade,
  foreign key (tenant_id, variant_id) references public.product_variants (tenant_id, id)
);

-- ---------------------------------------------------------------------
-- Stock transfers (between warehouses, possibly different branches)
-- ---------------------------------------------------------------------
create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  code text not null,
  from_branch_id uuid not null,
  from_warehouse_id uuid not null,
  to_branch_id uuid not null,
  to_warehouse_id uuid not null,
  status text not null default 'draft' check (status in ('draft', 'in_transit', 'received', 'canceled')),
  note text,
  created_by uuid references public.profiles (id),
  sent_at timestamptz,
  received_at timestamptz,
  received_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, code),
  check (from_warehouse_id <> to_warehouse_id),
  foreign key (tenant_id, from_branch_id) references public.branches (tenant_id, id),
  foreign key (tenant_id, to_branch_id) references public.branches (tenant_id, id),
  foreign key (tenant_id, from_warehouse_id) references public.warehouses (tenant_id, id),
  foreign key (tenant_id, to_warehouse_id) references public.warehouses (tenant_id, id)
);
create trigger trg_stock_transfers_updated before update on public.stock_transfers
  for each row execute function app.touch_updated_at();

create table public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  transfer_id uuid not null,
  variant_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  received_quantity numeric(14,3) check (received_quantity is null or received_quantity >= 0),
  unique (transfer_id, variant_id),
  foreign key (tenant_id, transfer_id) references public.stock_transfers (tenant_id, id) on delete cascade,
  foreign key (tenant_id, variant_id) references public.product_variants (tenant_id, id)
);
