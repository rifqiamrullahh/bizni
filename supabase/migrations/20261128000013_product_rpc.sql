-- =====================================================================
-- KasirPro — 0013 save_product: atomic product + variants + barcodes.
-- SECURITY INVOKER: runs with the caller's privileges, so RLS
-- (products.manage) is enforced while the whole save is one transaction.
-- =====================================================================
create or replace function public.save_product(p jsonb)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_tenant uuid := (p ->> 'tenant_id')::uuid;
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_variant jsonb;
  v_variant_id uuid;
  v_keep uuid[] := '{}';
  v_first boolean := true;
  v_barcode text;
  v_rows integer;
begin
  if not app.has_permission(v_tenant, 'products.manage') then
    raise exception 'Tidak memiliki izin mengelola produk' using errcode = '42501';
  end if;
  if jsonb_typeof(p -> 'variants') <> 'array' or jsonb_array_length(p -> 'variants') = 0 then
    raise exception 'Minimal satu varian' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.products (tenant_id, name, description, category_id, brand_id, unit_id, image_path,
                                 has_variants, track_stock, status, created_by)
    values (v_tenant, p ->> 'name', nullif(p ->> 'description', ''), nullif(p ->> 'category_id', '')::uuid,
            nullif(p ->> 'brand_id', '')::uuid, nullif(p ->> 'unit_id', '')::uuid, nullif(p ->> 'image_path', ''),
            jsonb_array_length(p -> 'variants') > 1, coalesce((p ->> 'track_stock')::boolean, true),
            coalesce(p ->> 'status', 'active')::public.record_status, auth.uid())
    returning id into v_id;
  else
    update public.products set
      name = p ->> 'name',
      description = nullif(p ->> 'description', ''),
      category_id = nullif(p ->> 'category_id', '')::uuid,
      brand_id = nullif(p ->> 'brand_id', '')::uuid,
      unit_id = nullif(p ->> 'unit_id', '')::uuid,
      image_path = nullif(p ->> 'image_path', ''),
      has_variants = jsonb_array_length(p -> 'variants') > 1,
      track_stock = coalesce((p ->> 'track_stock')::boolean, true),
      status = coalesce(p ->> 'status', 'active')::public.record_status
    where id = v_id and tenant_id = v_tenant and deleted_at is null;
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'Produk tidak ditemukan' using errcode = '22023';
    end if;
  end if;

  for v_variant in select * from jsonb_array_elements(p -> 'variants') loop
    v_variant_id := nullif(v_variant ->> 'id', '')::uuid;
    if v_variant_id is null then
      insert into public.product_variants (tenant_id, product_id, sku, name, attributes, cost_price, sell_price,
        wholesale_price, wholesale_min_qty, member_price, min_stock, is_default, status)
      values (v_tenant, v_id, v_variant ->> 'sku', coalesce(v_variant ->> 'name', ''),
        coalesce(v_variant -> 'attributes', '{}'::jsonb), (v_variant ->> 'cost_price')::bigint,
        (v_variant ->> 'sell_price')::bigint, (v_variant ->> 'wholesale_price')::bigint,
        (v_variant ->> 'wholesale_min_qty')::numeric, (v_variant ->> 'member_price')::bigint,
        coalesce((v_variant ->> 'min_stock')::numeric, 0), false,
        coalesce(v_variant ->> 'status', 'active')::public.record_status)
      returning id into v_variant_id;
    else
      update public.product_variants set
        sku = v_variant ->> 'sku',
        name = coalesce(v_variant ->> 'name', ''),
        attributes = coalesce(v_variant -> 'attributes', '{}'::jsonb),
        cost_price = (v_variant ->> 'cost_price')::bigint,
        sell_price = (v_variant ->> 'sell_price')::bigint,
        wholesale_price = (v_variant ->> 'wholesale_price')::bigint,
        wholesale_min_qty = (v_variant ->> 'wholesale_min_qty')::numeric,
        member_price = (v_variant ->> 'member_price')::bigint,
        min_stock = coalesce((v_variant ->> 'min_stock')::numeric, 0),
        status = coalesce(v_variant ->> 'status', 'active')::public.record_status
      where id = v_variant_id and product_id = v_id and tenant_id = v_tenant and deleted_at is null;
      get diagnostics v_rows = row_count;
      if v_rows = 0 then
        raise exception 'Varian tidak ditemukan' using errcode = '22023';
      end if;
    end if;
    v_keep := v_keep || v_variant_id;

    v_barcode := nullif(trim(v_variant ->> 'barcode'), '');
    if v_barcode is null then
      delete from public.product_barcodes where variant_id = v_variant_id;
    elsif not exists (select 1 from public.product_barcodes where variant_id = v_variant_id and barcode = v_barcode) then
      delete from public.product_barcodes where variant_id = v_variant_id;
      insert into public.product_barcodes (tenant_id, variant_id, barcode, format, is_primary)
      values (v_tenant, v_variant_id, v_barcode, coalesce(v_variant ->> 'barcode_format', 'CODE128')::public.barcode_format, true);
    else
      update public.product_barcodes
        set format = coalesce(v_variant ->> 'barcode_format', 'CODE128')::public.barcode_format
      where variant_id = v_variant_id and barcode = v_barcode;
    end if;
  end loop;

  -- Variants removed from the form are soft-deleted (history keeps references)
  update public.product_variants set deleted_at = now(), is_default = false
  where product_id = v_id and tenant_id = v_tenant and deleted_at is null and not (id = any (v_keep));
  delete from public.product_barcodes b using public.product_variants v
  where b.variant_id = v.id and v.product_id = v_id and v.deleted_at is not null;

  -- First variant in the list is the default
  update public.product_variants set is_default = (id = v_keep[1])
  where product_id = v_id and tenant_id = v_tenant and deleted_at is null;

  return v_id;
end;
$$;
revoke all on function public.save_product(jsonb) from public, anon;
grant execute on function public.save_product(jsonb) to authenticated;

create or replace function public.delete_product(p_tenant uuid, p_product uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not app.has_permission(p_tenant, 'products.manage') then
    raise exception 'Tidak memiliki izin mengelola produk' using errcode = '42501';
  end if;
  update public.products set deleted_at = now(), status = 'inactive' where id = p_product and tenant_id = p_tenant and deleted_at is null;
  update public.product_variants set deleted_at = now() where product_id = p_product and tenant_id = p_tenant and deleted_at is null;
  delete from public.product_barcodes b using public.product_variants v where b.variant_id = v.id and v.product_id = p_product;
end;
$$;
revoke all on function public.delete_product(uuid, uuid) from public, anon;
grant execute on function public.delete_product(uuid, uuid) to authenticated;
