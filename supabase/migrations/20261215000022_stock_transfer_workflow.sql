-- =====================================================================
-- Bizni — 0022 Stock transfer workflow
-- Send/receive are atomic ledger operations with branch authorization.
-- =====================================================================

create or replace function public.create_stock_transfer(
  p_tenant uuid,
  p_actor uuid,
  p_from_branch uuid,
  p_from_warehouse uuid,
  p_to_branch uuid,
  p_to_warehouse uuid,
  p_code text,
  p_items jsonb,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_transfer uuid;
  v_item jsonb;
  v_variant uuid;
  v_quantity numeric;
begin
  if p_code is null or char_length(trim(p_code)) not between 1 and 40 then
    raise exception 'Kode transfer tidak valid' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 1000 then
    raise exception 'Daftar barang transfer tidak valid' using errcode = '22023';
  end if;
  if (select count(*) <> count(distinct value ->> 'variantId') from jsonb_array_elements(p_items)) then
    raise exception 'Varian duplikat dalam transfer' using errcode = '22023';
  end if;
  if p_from_branch = p_to_branch and p_from_warehouse = p_to_warehouse then
    raise exception 'Gudang asal dan tujuan harus berbeda' using errcode = '22023';
  end if;
  if not app.user_has_permission(p_actor, p_tenant, 'inventory.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, p_from_branch)
     or not app.user_can_access_branch(p_actor, p_tenant, p_to_branch) then
    raise exception 'Tidak memiliki izin pada kedua cabang transfer' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.warehouses
    where tenant_id = p_tenant and id = p_from_warehouse
      and branch_id = p_from_branch and status = 'active'
  ) or not exists (
    select 1 from public.warehouses
    where tenant_id = p_tenant and id = p_to_warehouse
      and branch_id = p_to_branch and status = 'active'
  ) then
    raise exception 'Gudang asal atau tujuan tidak valid' using errcode = '22023';
  end if;

  insert into public.stock_transfers (
    tenant_id, code, from_branch_id, from_warehouse_id,
    to_branch_id, to_warehouse_id, note, created_by
  ) values (
    p_tenant, trim(p_code), p_from_branch, p_from_warehouse,
    p_to_branch, p_to_warehouse, nullif(trim(p_note), ''), p_actor
  ) returning id into v_transfer;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_variant := (v_item ->> 'variantId')::uuid;
    v_quantity := (v_item ->> 'quantity')::numeric;
    if v_quantity is null or v_quantity <= 0 or v_quantity > 1000000
       or v_quantity <> round(v_quantity, 3) then
      raise exception 'Kuantitas transfer tidak valid' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.product_variants
      where tenant_id = p_tenant and id = v_variant and deleted_at is null
    ) then
      raise exception 'Varian produk tidak ditemukan' using errcode = '22023';
    end if;
    insert into public.stock_transfer_items (tenant_id, transfer_id, variant_id, quantity)
    values (p_tenant, v_transfer, v_variant, v_quantity);
  end loop;
  return v_transfer;
end;
$$;

create or replace function public.send_stock_transfer(
  p_tenant uuid,
  p_actor uuid,
  p_transfer uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc public.stock_transfers%rowtype;
  v_item record;
  v_available numeric(14,3);
  v_cost bigint;
  v_count integer := 0;
begin
  select * into v_doc
  from public.stock_transfers
  where tenant_id = p_tenant and id = p_transfer
  for update;
  if not found then
    raise exception 'Dokumen transfer tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_doc.status <> 'draft' then
    raise exception 'Transfer tidak lagi berstatus draft' using errcode = '55000';
  end if;
  if not app.user_has_permission(p_actor, p_tenant, 'inventory.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, v_doc.from_branch_id) then
    raise exception 'Tidak memiliki izin mengirim transfer dari cabang ini' using errcode = '42501';
  end if;

  for v_item in
    select variant_id, quantity from public.stock_transfer_items
    where tenant_id = p_tenant and transfer_id = p_transfer
    order by variant_id
  loop
    insert into public.stock_balances (tenant_id, warehouse_id, variant_id, quantity)
    values (p_tenant, v_doc.from_warehouse_id, v_item.variant_id, 0)
    on conflict (warehouse_id, variant_id) do nothing;

    select quantity into v_available
    from public.stock_balances
    where tenant_id = p_tenant and warehouse_id = v_doc.from_warehouse_id
      and variant_id = v_item.variant_id
    for update;

    if v_available < v_item.quantity then
      raise exception 'Stok tidak cukup untuk varian % (tersedia %, dibutuhkan %)',
        v_item.variant_id, v_available, v_item.quantity using errcode = '23514';
    end if;
    select cost_price into v_cost from public.product_variants
    where tenant_id = p_tenant and id = v_item.variant_id and deleted_at is null;
    if not found then
      raise exception 'Varian produk tidak tersedia' using errcode = '22023';
    end if;

    insert into public.stock_movements (
      tenant_id, branch_id, warehouse_id, variant_id, movement_type,
      quantity, unit_cost, reference_type, reference_id, note, created_by
    ) values (
      p_tenant, v_doc.from_branch_id, v_doc.from_warehouse_id, v_item.variant_id,
      'transfer_out', -v_item.quantity, v_cost, 'transfer', p_transfer,
      left(coalesce(v_doc.note, 'Transfer ' || v_doc.code), 300), p_actor
    );
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    raise exception 'Transfer belum memiliki barang' using errcode = '22023';
  end if;
  update public.stock_transfers set status = 'in_transit', sent_at = now()
  where tenant_id = p_tenant and id = p_transfer;
  return v_count;
end;
$$;

create or replace function public.receive_stock_transfer(
  p_tenant uuid,
  p_actor uuid,
  p_transfer uuid,
  p_received jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc public.stock_transfers%rowtype;
  v_item jsonb;
  v_transfer_item public.stock_transfer_items%rowtype;
  v_variant uuid;
  v_quantity numeric;
  v_delta numeric;
  v_total integer := 0;
  v_complete boolean;
  v_cost bigint;
begin
  if p_received is null or jsonb_typeof(p_received) is distinct from 'array'
     or jsonb_array_length(p_received) < 1 or jsonb_array_length(p_received) > 1000 then
    raise exception 'Daftar penerimaan transfer tidak valid' using errcode = '22023';
  end if;
  if (select count(*) <> count(distinct value ->> 'variantId') from jsonb_array_elements(p_received)) then
    raise exception 'Varian duplikat dalam penerimaan' using errcode = '22023';
  end if;

  select * into v_doc
  from public.stock_transfers
  where tenant_id = p_tenant and id = p_transfer
  for update;
  if not found then
    raise exception 'Dokumen transfer tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_doc.status = 'received' then
    -- A lost response after the final receipt can be retried safely.
    for v_item in select * from jsonb_array_elements(p_received) loop
      v_variant := (v_item ->> 'variantId')::uuid;
      v_quantity := (v_item ->> 'receivedQuantity')::numeric;
      select * into v_transfer_item
      from public.stock_transfer_items
      where tenant_id = p_tenant and transfer_id = p_transfer and variant_id = v_variant;
      if not found or v_quantity is distinct from v_transfer_item.received_quantity then
        raise exception 'Transfer sudah selesai dengan jumlah penerimaan berbeda' using errcode = '55000';
      end if;
    end loop;
    return jsonb_build_object('received_items', 0, 'completed', true);
  end if;
  if v_doc.status <> 'in_transit' then
    raise exception 'Transfer belum dikirim atau sudah selesai' using errcode = '55000';
  end if;
  if not app.user_has_permission(p_actor, p_tenant, 'inventory.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, v_doc.to_branch_id) then
    raise exception 'Tidak memiliki izin menerima transfer pada cabang tujuan' using errcode = '42501';
  end if;

  for v_item in select * from jsonb_array_elements(p_received) loop
    v_variant := (v_item ->> 'variantId')::uuid;
    v_quantity := (v_item ->> 'receivedQuantity')::numeric;
    if v_quantity is null or v_quantity < 0 or v_quantity > 1000000
       or v_quantity <> round(v_quantity, 3) then
      raise exception 'Kuantitas penerimaan tidak valid' using errcode = '22023';
    end if;

    select * into v_transfer_item
    from public.stock_transfer_items
    where tenant_id = p_tenant and transfer_id = p_transfer and variant_id = v_variant
    for update;
    if not found then
      raise exception 'Varian tidak termasuk dalam transfer' using errcode = '22023';
    end if;
    if v_quantity < coalesce(v_transfer_item.received_quantity, 0)
       or v_quantity > v_transfer_item.quantity then
      raise exception 'Jumlah diterima harus kumulatif dan tidak melebihi jumlah yang dikirim untuk varian %', v_variant using errcode = '23514';
    end if;
    v_delta := v_quantity - coalesce(v_transfer_item.received_quantity, 0);
    if v_delta = 0 then
      continue;
    end if;

    select cost_price into v_cost from public.product_variants
    where tenant_id = p_tenant and id = v_variant and deleted_at is null;
    if not found then
      raise exception 'Varian produk tidak tersedia' using errcode = '22023';
    end if;
    insert into public.stock_movements (
      tenant_id, branch_id, warehouse_id, variant_id, movement_type,
      quantity, unit_cost, reference_type, reference_id, note, created_by
    ) values (
      p_tenant, v_doc.to_branch_id, v_doc.to_warehouse_id, v_variant,
      'transfer_in', v_delta, v_cost, 'transfer', p_transfer,
      left(coalesce(v_doc.note, 'Transfer ' || v_doc.code), 300), p_actor
    );
    update public.stock_transfer_items
    set received_quantity = v_quantity
    where tenant_id = p_tenant and transfer_id = p_transfer and variant_id = v_variant;
    v_total := v_total + 1;
  end loop;

  select bool_and(coalesce(received_quantity, 0) >= quantity) into v_complete
  from public.stock_transfer_items
  where tenant_id = p_tenant and transfer_id = p_transfer;

  if v_complete then
    update public.stock_transfers
    set status = 'received', received_at = now(), received_by = p_actor
    where tenant_id = p_tenant and id = p_transfer;
  end if;
  return jsonb_build_object('received_items', v_total, 'completed', coalesce(v_complete, false));
end;
$$;

-- Transfer drafts are changed only through the validated RPCs.
drop policy if exists stock_transfers_insert on public.stock_transfers;
drop policy if exists stock_transfers_update on public.stock_transfers;
drop policy if exists stock_transfer_items_write on public.stock_transfer_items;

revoke all on function public.create_stock_transfer(uuid, uuid, uuid, uuid, uuid, uuid, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.send_stock_transfer(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.receive_stock_transfer(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.create_stock_transfer(uuid, uuid, uuid, uuid, uuid, uuid, text, jsonb, text) to service_role;
grant execute on function public.send_stock_transfer(uuid, uuid, uuid) to service_role;
grant execute on function public.receive_stock_transfer(uuid, uuid, uuid, jsonb) to service_role;
