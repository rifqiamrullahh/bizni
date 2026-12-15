-- Atomic product + initial stock save. This SECURITY DEFINER wrapper validates the
-- caller via auth.uid(), then runs product persistence and stock ledger writes
-- in the same database transaction. Any stock failure rolls back the product.
create or replace function public.save_product_with_initial_stock(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := nullif(p ->> 'tenant_id', '')::uuid;
  v_branch uuid := nullif(p ->> 'branch_id', '')::uuid;
  v_product uuid;
  v_warehouse uuid;
  v_variant jsonb;
  v_variant_id uuid;
  v_initial numeric;
  v_track_stock boolean := coalesce((p ->> 'track_stock')::boolean, true);
  v_needs_initial_stock boolean := false;
begin
  if v_tenant is null or not app.has_permission(v_tenant, 'products.manage') then
    raise exception 'Tidak memiliki izin mengelola produk' using errcode = '42501';
  end if;

  if jsonb_typeof(p -> 'variants') <> 'array' or jsonb_array_length(p -> 'variants') = 0 then
    raise exception 'Minimal satu varian' using errcode = '22023';
  end if;

  if nullif(p ->> 'id', '') is null and v_track_stock then
    select exists (
      select 1 from jsonb_array_elements(p -> 'variants') as e(value)
      where coalesce(nullif(e.value ->> 'initial_stock', '')::numeric, 0) > 0
    ) into v_needs_initial_stock;
  end if;

  if v_needs_initial_stock then
    if not app.has_permission(v_tenant, 'inventory.manage') then
      raise exception 'Tidak memiliki izin mengisi stok awal' using errcode = '42501';
    end if;
    if v_branch is null or not app.can_access_branch(v_tenant, v_branch) then
      raise exception 'Cabang aktif tidak valid atau tidak dapat diakses' using errcode = '42501';
    end if;

    select id into v_warehouse
    from public.warehouses
    where tenant_id = v_tenant and branch_id = v_branch
      and is_default and status = 'active';

    if v_warehouse is null then
      raise exception 'Cabang belum memiliki gudang default aktif' using errcode = '22023';
    end if;
  end if;

  v_product := public.save_product(p);

  if v_needs_initial_stock then
    for v_variant in select * from jsonb_array_elements(p -> 'variants') loop
      v_initial := coalesce(nullif(v_variant ->> 'initial_stock', '')::numeric, 0);
      if v_initial > 0 then
        v_variant_id := null;
        select id into v_variant_id
        from public.product_variants
        where tenant_id = v_tenant and product_id = v_product
          and sku = v_variant ->> 'sku' and deleted_at is null;

        if v_variant_id is null then
          raise exception 'Varian untuk stok awal tidak ditemukan' using errcode = '22023';
        end if;

        perform public.adjust_stock(
          v_tenant, auth.uid(), v_warehouse, v_variant_id,
          'initial', v_initial, 'Stok awal'
        );
      end if;
    end loop;
  end if;

  return v_product;
end;
$$;
revoke all on function public.save_product_with_initial_stock(jsonb) from public, anon;
grant execute on function public.save_product_with_initial_stock(jsonb) to authenticated;
