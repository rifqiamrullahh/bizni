-- =====================================================================
-- Bizni — Purchasing workflows (atomic receiving, payments, returns)
-- All financial and stock mutations are service-role-only RPCs.
-- Idempotency keys make retries safe after network timeouts.
-- =====================================================================

-- A receipt is an immutable record of one physical delivery.
create table public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  purchase_id uuid not null,
  client_tx_id uuid not null,
  received_at timestamptz not null default now(),
  received_by uuid not null references public.profiles(id),
  note text,
  unique (tenant_id, id),
  unique (tenant_id, client_tx_id),
  foreign key (tenant_id, purchase_id) references public.purchases(tenant_id, id)
);
create index idx_purchase_receipts_purchase on public.purchase_receipts(tenant_id, purchase_id, received_at desc);
create trigger trg_purchase_receipts_immutable before update or delete on public.purchase_receipts
  for each row execute function app.forbid_mutation();

create table public.purchase_receipt_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  receipt_id uuid not null,
  purchase_item_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost bigint not null check (unit_cost >= 0),
  unique (tenant_id, id),
  foreign key (tenant_id, receipt_id) references public.purchase_receipts(tenant_id, id) on delete cascade,
  foreign key (tenant_id, purchase_item_id) references public.purchase_items(tenant_id, id)
);

-- Track supplier credit created by returns, so payable balances remain correct
-- even when the supplier is paid before goods are returned.
alter table public.purchases
  add column returned_amount bigint not null default 0 check (returned_amount >= 0 and returned_amount <= grand_total),
  add column supplier_credit_amount bigint generated always as (greatest(paid_amount + returned_amount - grand_total, 0)) stored,
  add column balance bigint generated always as (greatest(grand_total - paid_amount - returned_amount, 0)) stored;

-- Add idempotency keys to append-only payment and return ledgers.
alter table public.purchase_payments add column client_tx_id uuid;
update public.purchase_payments set client_tx_id = gen_random_uuid() where client_tx_id is null;
alter table public.purchase_payments alter column client_tx_id set default gen_random_uuid();
alter table public.purchase_payments alter column client_tx_id set not null;
alter table public.purchase_payments add constraint uq_purchase_payments_client_tx unique (tenant_id, client_tx_id);

alter table public.purchase_returns add column client_tx_id uuid;
update public.purchase_returns set client_tx_id = gen_random_uuid() where client_tx_id is null;
alter table public.purchase_returns alter column client_tx_id set default gen_random_uuid();
alter table public.purchase_returns alter column client_tx_id set not null;
alter table public.purchase_returns add constraint uq_purchase_returns_client_tx unique (tenant_id, client_tx_id);

-- Purchasing records are branch-scoped. Original tenant-only policies could
-- expose documents from branches outside a member's assignment.
drop policy if exists purchases_select on public.purchases;
create policy purchases_select on public.purchases for select to authenticated
  using (app.has_permission(tenant_id, 'purchases.view') and app.can_access_branch(tenant_id, branch_id));

drop policy if exists purchases_insert on public.purchases;
create policy purchases_insert on public.purchases for insert to authenticated
  with check (app.has_permission(tenant_id, 'purchases.manage')
    and app.can_access_branch(tenant_id, branch_id) and status in ('draft', 'ordered') and paid_amount = 0);

drop policy if exists purchases_update on public.purchases;
create policy purchases_update on public.purchases for update to authenticated
  using (app.has_permission(tenant_id, 'purchases.manage')
    and app.can_access_branch(tenant_id, branch_id) and status in ('draft', 'ordered'))
  with check (app.has_permission(tenant_id, 'purchases.manage')
    and app.can_access_branch(tenant_id, branch_id)
    and status in ('draft', 'ordered', 'canceled') and received_at is null);

drop policy if exists purchase_items_select on public.purchase_items;
create policy purchase_items_select on public.purchase_items for select to authenticated
  using (app.has_permission(tenant_id, 'purchases.view') and exists (
    select 1 from public.purchases p where p.tenant_id = purchase_items.tenant_id
      and p.id = purchase_items.purchase_id and app.can_access_branch(p.tenant_id, p.branch_id)
  ));

drop policy if exists purchase_items_write on public.purchase_items;
create policy purchase_items_write on public.purchase_items for all to authenticated
  using (app.has_permission(tenant_id, 'purchases.manage') and exists (
    select 1 from public.purchases p where p.tenant_id = purchase_items.tenant_id
      and p.id = purchase_items.purchase_id and p.status in ('draft', 'ordered')
      and app.can_access_branch(p.tenant_id, p.branch_id)
  ))
  with check (app.has_permission(tenant_id, 'purchases.manage') and received_quantity = 0 and exists (
    select 1 from public.purchases p where p.tenant_id = purchase_items.tenant_id
      and p.id = purchase_items.purchase_id and p.status in ('draft', 'ordered')
      and app.can_access_branch(p.tenant_id, p.branch_id)
  ));

drop policy if exists purchase_payments_select on public.purchase_payments;
create policy purchase_payments_select on public.purchase_payments for select to authenticated
  using (app.has_permission(tenant_id, 'purchases.view') and exists (
    select 1 from public.purchases p where p.tenant_id = purchase_payments.tenant_id
      and p.id = purchase_payments.purchase_id and app.can_access_branch(p.tenant_id, p.branch_id)
  ));

drop policy if exists purchase_returns_select on public.purchase_returns;
create policy purchase_returns_select on public.purchase_returns for select to authenticated
  using (app.has_permission(tenant_id, 'purchases.view') and exists (
    select 1 from public.purchases p where p.tenant_id = purchase_returns.tenant_id
      and p.id = purchase_returns.purchase_id and app.can_access_branch(p.tenant_id, p.branch_id)
  ));

drop policy if exists purchase_return_items_select on public.purchase_return_items;
create policy purchase_return_items_select on public.purchase_return_items for select to authenticated
  using (app.has_permission(tenant_id, 'purchases.view') and exists (
    select 1 from public.purchase_returns r join public.purchases p
      on p.tenant_id = r.tenant_id and p.id = r.purchase_id
    where r.tenant_id = purchase_return_items.tenant_id and r.id = purchase_return_items.purchase_return_id
      and app.can_access_branch(p.tenant_id, p.branch_id)
  ));

alter table public.purchase_receipts enable row level security;
alter table public.purchase_receipt_items enable row level security;
create policy purchase_receipts_select on public.purchase_receipts for select to authenticated
  using (app.has_permission(tenant_id, 'purchases.view') and exists (
    select 1 from public.purchases p where p.tenant_id = purchase_receipts.tenant_id
      and p.id = purchase_receipts.purchase_id and app.can_access_branch(p.tenant_id, p.branch_id)
  ));
create policy purchase_receipt_items_select on public.purchase_receipt_items for select to authenticated
  using (app.has_permission(tenant_id, 'purchases.view') and exists (
    select 1 from public.purchase_receipts r join public.purchases p
      on p.tenant_id = r.tenant_id and p.id = r.purchase_id
    where r.tenant_id = purchase_receipt_items.tenant_id and r.id = purchase_receipt_items.receipt_id
      and app.can_access_branch(p.tenant_id, p.branch_id)
  ));

-- Create a purchase order atomically; client retries return the original order.
alter table public.purchases
  add column client_tx_id uuid not null default gen_random_uuid();
create unique index uq_purchases_client_tx on public.purchases(tenant_id, client_tx_id);

create or replace function public.create_purchase(
  p_tenant uuid, p_actor uuid, p_client_tx_id uuid, p_supplier_id uuid,
  p_branch_id uuid, p_warehouse_id uuid, p_items jsonb,
  p_due_date date default null, p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_supplier public.suppliers;
  v_warehouse public.warehouses;
  v_variant public.product_variants;
  v_item jsonb;
  v_qty numeric(14,3);
  v_cost bigint;
  v_line bigint;
  v_subtotal bigint := 0;
  v_purchase_id uuid;
  v_po text;
  v_existing public.purchases;
begin
  if p_client_tx_id is null
     or (case when jsonb_typeof(p_items) = 'array' then jsonb_array_length(p_items) else 0 end) = 0
     or (case when jsonb_typeof(p_items) = 'array' then jsonb_array_length(p_items) else 0 end) > 200 then
    raise exception 'Daftar barang pembelian tidak valid' using errcode = '22023';
  end if;
  if not app.user_has_permission(p_actor, p_tenant, 'purchases.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, p_branch_id) then
    raise exception 'Tidak memiliki izin membuat pembelian di cabang ini' using errcode = '42501';
  end if;
  select * into v_existing from public.purchases
    where tenant_id = p_tenant and client_tx_id = p_client_tx_id;
  if found then
    if v_existing.branch_id <> p_branch_id then
      raise exception 'Kunci transaksi sudah digunakan di cabang lain' using errcode = '23505';
    end if;
    return jsonb_build_object('purchase_id', v_existing.id, 'po_number', v_existing.po_number, 'duplicate', true);
  end if;
  select * into v_supplier from public.suppliers
    where tenant_id = p_tenant and id = p_supplier_id and deleted_at is null;
  if not found then raise exception 'Supplier tidak ditemukan' using errcode = '22023'; end if;
  select * into v_warehouse from public.warehouses
    where tenant_id = p_tenant and id = p_warehouse_id and branch_id = p_branch_id and status = 'active';
  if not found then raise exception 'Gudang tidak aktif atau bukan milik cabang ini' using errcode = '22023'; end if;

  v_purchase_id := gen_random_uuid();
  v_po := 'PO-' || to_char(now() at time zone 'UTC', 'YYYYMMDD') || '-' || upper(substr(replace(v_purchase_id::text, '-', ''), 1, 8));

  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item ->> 'variant_id', '') = '' then
      raise exception 'Varian barang wajib diisi' using errcode = '22023';
    end if;
    v_qty := (v_item ->> 'quantity')::numeric;
    v_cost := (v_item ->> 'unit_cost')::bigint;
    if v_qty is null or v_qty <= 0 or v_qty > 1000000
       or abs(v_qty * 1000 - round(v_qty * 1000)) > 0
       or v_cost is null or v_cost < 0 or v_cost > 1000000000000 then
      raise exception 'Kuantitas atau harga modal tidak valid' using errcode = '22023';
    end if;
    select pv.* into v_variant from public.product_variants pv
      join public.products p on p.tenant_id = pv.tenant_id and p.id = pv.product_id
      where pv.tenant_id = p_tenant and pv.id = (v_item ->> 'variant_id')::uuid
        and pv.deleted_at is null and pv.status = 'active' and p.deleted_at is null and p.status = 'active';
    if not found then raise exception 'Produk/varian tidak aktif atau tidak ditemukan' using errcode = '22023'; end if;
    v_line := round(v_qty * v_cost)::bigint;
    if v_subtotal > 1000000000000 - v_line then
      raise exception 'Total pembelian terlalu besar' using errcode = '22023';
    end if;
    v_subtotal := v_subtotal + v_line;
  end loop;

  begin
    insert into public.purchases(id, tenant_id, supplier_id, branch_id, warehouse_id,
      po_number, status, due_date, subtotal, grand_total, created_by, client_tx_id, note)
    values(v_purchase_id, p_tenant, p_supplier_id, p_branch_id, p_warehouse_id,
      v_po, 'ordered', p_due_date, v_subtotal, v_subtotal, p_actor, p_client_tx_id,
      left(nullif(trim(p_note), ''), 500));
  exception when unique_violation then
    -- Concurrent retry: return the already committed order, but never disclose
    -- a purchase from another branch in the same tenant.
    select * into v_existing from public.purchases
      where tenant_id = p_tenant and client_tx_id = p_client_tx_id;
    if not found then raise; end if;
    if v_existing.branch_id <> p_branch_id then
      raise exception 'Kunci transaksi sudah digunakan di cabang lain' using errcode = '23505';
    end if;
    return jsonb_build_object('purchase_id', v_existing.id, 'po_number', v_existing.po_number, 'duplicate', true);
  end;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::numeric;
    v_cost := (v_item ->> 'unit_cost')::bigint;
    v_line := round(v_qty * v_cost)::bigint;
    insert into public.purchase_items(tenant_id, purchase_id, variant_id, quantity, unit_cost, line_total)
    values(p_tenant, v_purchase_id, (v_item ->> 'variant_id')::uuid, v_qty, v_cost, v_line);
  end loop;

  return jsonb_build_object('purchase_id', v_purchase_id, 'po_number', v_po, 'duplicate', false);
end;
$$;

-- Receive all/part of an order in one transaction. Repeated client_tx_id
-- returns the original receipt and never applies stock twice.
create or replace function public.receive_purchase(
  p_tenant uuid, p_actor uuid, p_purchase_id uuid, p_client_tx_id uuid,
  p_items jsonb, p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase public.purchases;
  v_receipt uuid;
  v_existing public.purchase_receipts;
  v_item jsonb;
  v_pi public.purchase_items;
  v_qty numeric(14,3);
  v_branch uuid;
  v_complete boolean;
  v_count integer := 0;
begin
  if p_client_tx_id is null or (case when jsonb_typeof(p_items) = 'array' then jsonb_array_length(p_items) else 0 end) = 0 then
    raise exception 'Kunci transaksi dan daftar barang wajib diisi' using errcode = '22023';
  end if;

  select * into v_purchase from public.purchases
  where tenant_id = p_tenant and id = p_purchase_id for update;
  if not found then raise exception 'Pembelian tidak ditemukan' using errcode = 'P0002'; end if;
  if not app.user_has_permission(p_actor, p_tenant, 'purchases.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, v_purchase.branch_id) then
    raise exception 'Tidak memiliki izin menerima pembelian di cabang ini' using errcode = '42501';
  end if;

  select * into v_existing from public.purchase_receipts
  where tenant_id = p_tenant and client_tx_id = p_client_tx_id;
  if found then
    if v_existing.purchase_id <> p_purchase_id then
      raise exception 'Kunci transaksi sudah digunakan untuk pembelian lain' using errcode = '23505';
    end if;
    return jsonb_build_object('receipt_id', v_existing.id, 'duplicate', true);
  end if;
  if v_purchase.status not in ('ordered', 'partially_received') then
    raise exception 'Status pembelian tidak dapat menerima barang: %', v_purchase.status using errcode = '22023';
  end if;

  insert into public.purchase_receipts(tenant_id, purchase_id, client_tx_id, received_by, note)
  values (p_tenant, p_purchase_id, p_client_tx_id, p_actor, left(nullif(trim(p_note), ''), 500))
  returning id into v_receipt;

  for v_item in
    select value from jsonb_array_elements(p_items)
    order by (value ->> 'purchase_item_id')::uuid
  loop
    if coalesce(v_item ->> 'purchase_item_id', '') = '' then
      raise exception 'Item pembelian tidak valid' using errcode = '22023';
    end if;
    v_qty := (v_item ->> 'quantity')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 1000000 then
      raise exception 'Kuantitas penerimaan tidak valid' using errcode = '22023';
    end if;
    select * into v_pi from public.purchase_items
    where tenant_id = p_tenant and id = (v_item ->> 'purchase_item_id')::uuid
      and purchase_id = p_purchase_id
    for update;
    if not found then raise exception 'Item bukan bagian dari pembelian ini' using errcode = '22023'; end if;
    if v_pi.received_quantity + v_qty > v_pi.quantity then
      raise exception 'Kuantitas penerimaan melebihi sisa pesanan' using errcode = '22023';
    end if;

    update public.purchase_items set received_quantity = received_quantity + v_qty
    where tenant_id = p_tenant and id = v_pi.id;

    insert into public.purchase_receipt_items(tenant_id, receipt_id, purchase_item_id, quantity, unit_cost)
    values (p_tenant, v_receipt, v_pi.id, v_qty, v_pi.unit_cost);

    select branch_id into v_branch from public.warehouses
    where tenant_id = p_tenant and id = v_purchase.warehouse_id;
    insert into public.stock_movements(
      tenant_id, branch_id, warehouse_id, variant_id, movement_type, quantity, unit_cost,
      reference_type, reference_id, note, created_by
    ) values (
      p_tenant, v_branch, v_purchase.warehouse_id, v_pi.variant_id, 'purchase_receipt', v_qty,
      v_pi.unit_cost, 'purchase_receipt', v_receipt, v_purchase.po_number, p_actor
    );
    v_count := v_count + 1;
  end loop;

  select not exists (
    select 1 from public.purchase_items
    where tenant_id = p_tenant and purchase_id = p_purchase_id and received_quantity < quantity
  ) into v_complete;
  update public.purchases
  set status = case when v_complete then 'received' else 'partially_received' end,
      received_at = case when v_complete then now() else received_at end,
      received_by = case when v_complete then p_actor else received_by end
  where tenant_id = p_tenant and id = p_purchase_id;

  return jsonb_build_object('receipt_id', v_receipt, 'duplicate', false,
    'status', case when v_complete then 'received' else 'partially_received' end, 'items_received', v_count);
end;
$$;

-- Record supplier payment; amount and cumulative paid balance are checked
-- under a row lock. The payment ledger is append-only and retry-safe.
create or replace function public.pay_purchase(
  p_tenant uuid, p_actor uuid, p_purchase_id uuid, p_client_tx_id uuid,
  p_payment_method_id uuid, p_amount bigint, p_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase public.purchases;
  v_payment_id uuid;
  v_existing public.purchase_payments;
  v_method public.payment_methods;
  v_paid bigint;
begin
  if p_client_tx_id is null or p_amount is null or p_amount <= 0 then
    raise exception 'Kunci transaksi dan nominal pembayaran wajib valid' using errcode = '22023';
  end if;
  select * into v_purchase from public.purchases
  where tenant_id = p_tenant and id = p_purchase_id for update;
  if not found then raise exception 'Pembelian tidak ditemukan' using errcode = 'P0002'; end if;
  if not app.user_has_permission(p_actor, p_tenant, 'purchases.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, v_purchase.branch_id) then
    raise exception 'Tidak memiliki izin membayar pembelian di cabang ini' using errcode = '42501';
  end if;
  select * into v_existing from public.purchase_payments
  where tenant_id = p_tenant and client_tx_id = p_client_tx_id;
  if found then
    if v_existing.purchase_id <> p_purchase_id then
      raise exception 'Kunci transaksi sudah digunakan untuk pembelian lain' using errcode = '23505';
    end if;
    return jsonb_build_object('payment_id', v_existing.id, 'duplicate', true);
  end if;
  if v_purchase.status = 'draft' or v_purchase.status = 'canceled' then
    raise exception 'Pembelian belum dapat dibayar' using errcode = '22023';
  end if;
  select * into v_method from public.payment_methods
  where tenant_id = p_tenant and id = p_payment_method_id and is_active;
  if not found or v_method.type = 'credit' then
    raise exception 'Metode pembayaran supplier tidak valid' using errcode = '22023';
  end if;
  if v_purchase.paid_amount + p_amount + v_purchase.returned_amount > v_purchase.grand_total then
    raise exception 'Pembayaran melebihi sisa tagihan supplier' using errcode = '22023';
  end if;

  insert into public.purchase_payments(tenant_id, purchase_id, payment_method_id, amount, reference, created_by, client_tx_id)
  values (p_tenant, p_purchase_id, p_payment_method_id, p_amount, left(nullif(trim(p_reference), ''), 120), p_actor, p_client_tx_id)
  returning id into v_payment_id;
  v_paid := v_purchase.paid_amount + p_amount;
  update public.purchases
  set paid_amount = v_paid,
      payment_status = case when v_paid + returned_amount >= grand_total then 'paid'::public.payment_status
                            when v_paid > 0 then 'partial'::public.payment_status
                            else 'unpaid'::public.payment_status end
  where tenant_id = p_tenant and id = p_purchase_id;

  return jsonb_build_object('payment_id', v_payment_id, 'duplicate', false, 'paid_amount', v_paid,
    'balance', greatest(v_purchase.grand_total - v_paid - v_purchase.returned_amount, 0));
end;
$$;

-- Return received goods only. Prevent returning quantities already returned
-- or no longer present in the purchase warehouse.
create or replace function public.return_purchase(
  p_tenant uuid, p_actor uuid, p_purchase_id uuid, p_client_tx_id uuid,
  p_items jsonb, p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_purchase public.purchases;
  v_return_id uuid;
  v_existing public.purchase_returns;
  v_item jsonb;
  v_pi public.purchase_items;
  v_qty numeric(14,3);
  v_already numeric(14,3);
  v_already_amount bigint;
  v_balance numeric(14,3);
  v_amount bigint;
  v_total bigint := 0;
  v_branch uuid;
  v_count integer := 0;
begin
  if p_client_tx_id is null or (case when jsonb_typeof(p_items) = 'array' then jsonb_array_length(p_items) else 0 end) = 0
     or p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'Kunci transaksi, barang, dan alasan retur wajib diisi' using errcode = '22023';
  end if;
  select * into v_purchase from public.purchases
  where tenant_id = p_tenant and id = p_purchase_id for update;
  if not found then raise exception 'Pembelian tidak ditemukan' using errcode = 'P0002'; end if;
  if not app.user_has_permission(p_actor, p_tenant, 'purchases.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, v_purchase.branch_id) then
    raise exception 'Tidak memiliki izin retur pembelian di cabang ini' using errcode = '42501';
  end if;
  select * into v_existing from public.purchase_returns
  where tenant_id = p_tenant and client_tx_id = p_client_tx_id;
  if found then
    if v_existing.purchase_id <> p_purchase_id then
      raise exception 'Kunci transaksi sudah digunakan untuk pembelian lain' using errcode = '23505';
    end if;
    return jsonb_build_object('return_id', v_existing.id, 'duplicate', true);
  end if;
  if v_purchase.status not in ('partially_received', 'received') then
    raise exception 'Belum ada barang yang dapat diretur' using errcode = '22023';
  end if;

  select branch_id into v_branch from public.warehouses
  where tenant_id = p_tenant and id = v_purchase.warehouse_id;
  v_return_id := gen_random_uuid();
  insert into public.purchase_returns( id, tenant_id, purchase_id, return_number, client_tx_id,
    warehouse_id, total_amount, reason, created_by)
  values (v_return_id, p_tenant, p_purchase_id,
    app.next_document_number(p_tenant, v_purchase.branch_id, 'purchase_return', 'RTB'),
    p_client_tx_id, v_purchase.warehouse_id, 0, left(trim(p_reason), 500), p_actor);

  for v_item in
    select value from jsonb_array_elements(p_items)
    order by (value ->> 'purchase_item_id')::uuid
  loop
    v_qty := (v_item ->> 'quantity')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 1000000 then
      raise exception 'Kuantitas retur tidak valid' using errcode = '22023';
    end if;
    select * into v_pi from public.purchase_items
    where tenant_id = p_tenant and id = (v_item ->> 'purchase_item_id')::uuid
      and purchase_id = p_purchase_id for update;
    if not found then raise exception 'Item bukan bagian dari pembelian ini' using errcode = '22023'; end if;
    select coalesce(sum(pri.quantity), 0), coalesce(sum(pri.amount), 0) into v_already, v_already_amount
    from public.purchase_return_items pri
    join public.purchase_returns pr on pr.id = pri.purchase_return_id and pr.tenant_id = pri.tenant_id
    where pri.tenant_id = p_tenant and pri.purchase_item_id = v_pi.id;
    if v_already + v_qty > v_pi.received_quantity then
      raise exception 'Kuantitas retur melebihi barang yang sudah diterima' using errcode = '22023';
    end if;
    insert into public.stock_balances(tenant_id, warehouse_id, variant_id, quantity)
    values (p_tenant, v_purchase.warehouse_id, v_pi.variant_id, 0) on conflict do nothing;
    select quantity into v_balance from public.stock_balances
    where warehouse_id = v_purchase.warehouse_id and variant_id = v_pi.variant_id for update;
    if v_balance < v_qty then
      raise exception 'Stok fisik tidak cukup untuk retur (tersedia %)', v_balance using errcode = 'P0002';
    end if;

    v_amount := round(v_pi.line_total::numeric * (v_already + v_qty) / v_pi.quantity)::bigint - v_already_amount;
    v_total := v_total + v_amount;
    insert into public.purchase_return_items(tenant_id, purchase_return_id, purchase_item_id, variant_id, quantity, amount)
    values (p_tenant, v_return_id, v_pi.id, v_pi.variant_id, v_qty, v_amount);
    insert into public.stock_movements(tenant_id, branch_id, warehouse_id, variant_id, movement_type,
      quantity, unit_cost, reference_type, reference_id, note, created_by)
    values (p_tenant, v_branch, v_purchase.warehouse_id, v_pi.variant_id, 'purchase_return',
      -v_qty, v_pi.unit_cost, 'purchase_return', v_return_id, left(trim(p_reason), 300), p_actor);
    v_count := v_count + 1;
  end loop;

  update public.purchase_returns set total_amount = v_total
  where tenant_id = p_tenant and id = v_return_id;
  update public.purchases
  set returned_amount = returned_amount + v_total,
      payment_status = case
        when paid_amount + returned_amount + v_total >= grand_total then 'paid'::public.payment_status
        when paid_amount + returned_amount + v_total > 0 then 'partial'::public.payment_status
        else 'unpaid'::public.payment_status
      end
  where tenant_id = p_tenant and id = p_purchase_id;
  return jsonb_build_object('return_id', v_return_id, 'duplicate', false, 'total_amount', v_total, 'items_returned', v_count);
end;
$$;

revoke all on function public.create_purchase(uuid, uuid, uuid, uuid, uuid, uuid, jsonb, date, text) from public, anon, authenticated;
grant execute on function public.create_purchase(uuid, uuid, uuid, uuid, uuid, uuid, jsonb, date, text) to service_role;

revoke all on function public.receive_purchase(uuid, uuid, uuid, uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.pay_purchase(uuid, uuid, uuid, uuid, uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.return_purchase(uuid, uuid, uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.receive_purchase(uuid, uuid, uuid, uuid, jsonb, text) to service_role;
grant execute on function public.pay_purchase(uuid, uuid, uuid, uuid, uuid, bigint, text) to service_role;
grant execute on function public.return_purchase(uuid, uuid, uuid, uuid, jsonb, text) to service_role;
