-- =====================================================================
-- Bizni — 0020 Atomic product + initial stock creation
-- Product, variants, barcodes and initial stock movements commit or roll back
-- as one database transaction.
-- =====================================================================

create or replace function public.save_product_with_initial_stock(
  p_product jsonb,
  p_branch uuid default null,
  p_initial_stock jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tenant uuid := (p_product ->> 'tenant_id')::uuid;
  v_product uuid;
  v_warehouse uuid;
  v_item jsonb;
  v_sku text;
  v_quantity numeric(14,3);
  v_variant uuid;
begin
  p_initial_stock := coalesce(p_initial_stock, '[]'::jsonb);
  if v_uid is null then
    raise exception 'Anda harus login' using errcode = '28000';
  end if;
  if jsonb_typeof(p_initial_stock) <> 'array' or jsonb_array_length(p_initial_stock) > 500 then
    raise exception 'Data stok awal tidak valid' using errcode = '22023';
  end if;

  -- Validate every permission and branch constraint before the first write.
  if not app.user_has_permission(v_uid, v_tenant, 'products.manage') then
    raise exception 'Tidak memiliki izin mengelola produk' using errcode = '42501';
  end if;
  if jsonb_array_length(p_initial_stock) > 0 then
    if p_branch is null
       or not app.user_has_permission(v_uid, v_tenant, 'inventory.manage')
       or not app.user_can_access_branch(v_uid, v_tenant, p_branch) then
      raise exception 'Tidak memiliki izin mengisi stok awal pada cabang ini' using errcode = '42501';
    end if;

    select id into v_warehouse
    from public.warehouses
    where tenant_id = v_tenant
      and branch_id = p_branch
      and is_default
      and status = 'active';
    if v_warehouse is null then
      raise exception 'Gudang default cabang tidak ditemukan' using errcode = '22023';
    end if;
  end if;

  -- Nested function calls execute inside this transaction. Any later error
  -- rolls back the product/variant/barcode writes as well.
  v_product := public.save_product(p_product);

  for v_item in select * from jsonb_array_elements(p_initial_stock) loop
    v_sku := nullif(trim(v_item ->> 'sku'), '');
    v_quantity := (v_item ->> 'quantity')::numeric;
    if v_sku is null or v_quantity is null or v_quantity <= 0
       or v_quantity > 1000000 or v_quantity <> round(v_quantity, 3) then
      raise exception 'SKU atau kuantitas stok awal tidak valid' using errcode = '22023';
    end if;

    select id into v_variant
    from public.product_variants
    where tenant_id = v_tenant
      and product_id = v_product
      and lower(sku) = lower(v_sku)
      and deleted_at is null;

    if v_variant is null then
      raise exception 'Varian untuk SKU % tidak ditemukan setelah penyimpanan', v_sku using errcode = '22023';
    end if;

    perform public.adjust_stock(
      v_tenant, v_uid, v_warehouse, v_variant,
      'initial'::public.stock_movement_type, v_quantity, 'Stok awal'
    );
    v_variant := null;
  end loop;

  return v_product;
end;
$$;

revoke all on function public.save_product_with_initial_stock(jsonb, uuid, jsonb) from public, anon;
grant execute on function public.save_product_with_initial_stock(jsonb, uuid, jsonb) to authenticated;
