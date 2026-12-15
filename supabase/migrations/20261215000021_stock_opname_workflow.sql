-- =====================================================================
-- Bizni — 0021 Stock opname workflow
-- Snapshot creation and confirmation are server-validated and atomic.
-- =====================================================================

-- Draft state is mutated only through the validated server RPCs below.
-- Remove broad client-side draft write policies inherited from migration 0009.
drop policy if exists stock_opnames_insert on public.stock_opnames;
drop policy if exists stock_opnames_update on public.stock_opnames;
drop policy if exists stock_opname_items_write on public.stock_opname_items;


create or replace function public.create_stock_opname(
  p_tenant uuid,
  p_actor uuid,
  p_branch uuid,
  p_warehouse uuid,
  p_code text,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_opname uuid;
begin
  if p_code is null or char_length(trim(p_code)) not between 1 and 40 then
    raise exception 'Kode stok opname tidak valid' using errcode = '22023';
  end if;
  if not app.user_has_permission(p_actor, p_tenant, 'inventory.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, p_branch) then
    raise exception 'Tidak memiliki izin membuat stok opname' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.warehouses
    where tenant_id = p_tenant and id = p_warehouse and branch_id = p_branch and status = 'active'
  ) then
    raise exception 'Gudang tidak ditemukan pada cabang ini' using errcode = '22023';
  end if;

  insert into public.stock_opnames (tenant_id, branch_id, warehouse_id, code, note, created_by)
  values (p_tenant, p_branch, p_warehouse, trim(p_code), nullif(trim(p_note), ''), p_actor)
  returning id into v_opname;

  insert into public.stock_opname_items (tenant_id, opname_id, variant_id, system_qty, counted_qty)
  select p_tenant, v_opname, pv.id,
         coalesce(sb.quantity, 0), coalesce(sb.quantity, 0)
  from public.product_variants pv
  join public.products p on p.tenant_id = pv.tenant_id and p.id = pv.product_id
  left join public.stock_balances sb
    on sb.tenant_id = p_tenant and sb.warehouse_id = p_warehouse and sb.variant_id = pv.id
  where pv.tenant_id = p_tenant and pv.deleted_at is null
    and p.deleted_at is null and p.track_stock and p.status = 'active';

  return v_opname;
end;
$$;

create or replace function public.update_stock_opname_counts(
  p_tenant uuid,
  p_actor uuid,
  p_opname uuid,
  p_counts jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc public.stock_opnames%rowtype;
  v_item jsonb;
  v_variant uuid;
  v_quantity numeric;
  v_count integer := 0;
begin
  if p_counts is null or jsonb_typeof(p_counts) is distinct from 'array' or jsonb_array_length(p_counts) > 5000 then
    raise exception 'Daftar hitung stok tidak valid' using errcode = '22023';
  end if;
  if (select count(*) <> count(distinct value ->> 'variantId') from jsonb_array_elements(p_counts)) then
    raise exception 'Varian duplikat dalam hasil hitung' using errcode = '22023';
  end if;
  select * into v_doc
  from public.stock_opnames
  where tenant_id = p_tenant and id = p_opname
  for update;
  if not found then
    raise exception 'Dokumen stok opname tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_doc.status <> 'draft' then
    raise exception 'Stok opname tidak lagi dapat diedit' using errcode = '55000';
  end if;
  if not app.user_has_permission(p_actor, p_tenant, 'inventory.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, v_doc.branch_id) then
    raise exception 'Tidak memiliki izin mengubah stok opname' using errcode = '42501';
  end if;

  for v_item in select * from jsonb_array_elements(p_counts) loop
    v_variant := (v_item ->> 'variantId')::uuid;
    v_quantity := (v_item ->> 'countedQty')::numeric;
    if v_quantity is null or v_quantity < 0 or v_quantity > 1000000
       or v_quantity <> round(v_quantity, 3) then
      raise exception 'Jumlah hitung harus 0 sampai 1.000.000 dengan maksimal 3 desimal' using errcode = '22023';
    end if;
    update public.stock_opname_items
    set counted_qty = v_quantity
    where tenant_id = p_tenant and opname_id = p_opname and variant_id = v_variant;
    if not found then
      raise exception 'Varian tidak termasuk dalam dokumen opname' using errcode = '22023';
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.confirm_stock_opname(
  p_tenant uuid,
  p_actor uuid,
  p_opname uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc public.stock_opnames%rowtype;
  v_item record;
  v_cost bigint;
  v_current numeric(14,3);
  v_delta numeric(14,3);
  v_count integer := 0;
begin
  select * into v_doc
  from public.stock_opnames
  where tenant_id = p_tenant and id = p_opname
  for update;

  if not found then
    raise exception 'Dokumen stok opname tidak ditemukan' using errcode = 'P0002';
  end if;
  if v_doc.status <> 'draft' then
    raise exception 'Stok opname sudah diproses' using errcode = '55000';
  end if;
  if not app.user_has_permission(p_actor, p_tenant, 'inventory.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, v_doc.branch_id) then
    raise exception 'Tidak memiliki izin mengonfirmasi stok opname' using errcode = '42501';
  end if;

  for v_item in
    select oi.variant_id, oi.counted_qty
    from public.stock_opname_items oi
    where oi.tenant_id = p_tenant and oi.opname_id = p_opname
    order by oi.variant_id
  loop
    -- Lock the balance so concurrent sales/adjustments serialize with the
    -- count correction. Rebase the document against the latest ledger value.
    insert into public.stock_balances (tenant_id, warehouse_id, variant_id, quantity)
    values (p_tenant, v_doc.warehouse_id, v_item.variant_id, 0)
    on conflict (warehouse_id, variant_id) do nothing;

    select quantity into v_current
    from public.stock_balances
    where tenant_id = p_tenant and warehouse_id = v_doc.warehouse_id and variant_id = v_item.variant_id
    for update;

    update public.stock_opname_items
    set system_qty = v_current
    where tenant_id = p_tenant and opname_id = p_opname and variant_id = v_item.variant_id;

    v_delta := v_item.counted_qty - v_current;
    if v_delta <> 0 then
      select cost_price into v_cost
      from public.product_variants
      where tenant_id = p_tenant and id = v_item.variant_id and deleted_at is null;
      if not found then
        raise exception 'Varian produk pada opname sudah tidak tersedia' using errcode = '22023';
      end if;

      insert into public.stock_movements (
        tenant_id, branch_id, warehouse_id, variant_id, movement_type,
        quantity, unit_cost, reference_type, reference_id, note, created_by
      ) values (
        p_tenant, v_doc.branch_id, v_doc.warehouse_id, v_item.variant_id, 'opname',
        v_delta, v_cost, 'opname', p_opname,
        left(coalesce(v_doc.note, 'Stok opname ' || v_doc.code), 300), p_actor
      );
      v_count := v_count + 1;
    end if;
  end loop;

  update public.stock_opnames
  set status = 'completed', confirmed_by = p_actor, confirmed_at = now()
  where tenant_id = p_tenant and id = p_opname;

  return v_count;
end;
$$;

revoke all on function public.create_stock_opname(uuid, uuid, uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.confirm_stock_opname(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.update_stock_opname_counts(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.create_stock_opname(uuid, uuid, uuid, uuid, text, text) to service_role;
grant execute on function public.confirm_stock_opname(uuid, uuid, uuid) to service_role;
grant execute on function public.update_stock_opname_counts(uuid, uuid, uuid, jsonb) to service_role;
