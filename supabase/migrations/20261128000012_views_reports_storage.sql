-- =====================================================================
-- KasirPro — 0012 Read models (security_invoker views), dashboard RPC,
-- storage buckets
-- =====================================================================

-- POS catalogue: one row per sellable variant. security_invoker => RLS of
-- the underlying tables applies to the caller.
create or replace view public.v_pos_catalog
with (security_invoker = true)
as
select
  pv.tenant_id,
  pv.id as variant_id,
  p.id as product_id,
  p.name as product_name,
  pv.name as variant_name,
  pv.sku,
  pv.sell_price,
  pv.member_price,
  pv.wholesale_price,
  pv.wholesale_min_qty,
  pv.min_stock,
  p.track_stock,
  p.category_id,
  c.name as category_name,
  p.image_path,
  u.name as unit_name,
  coalesce(u.allow_decimal, false) as allow_decimal,
  coalesce(
    (select array_agg(b.barcode order by b.is_primary desc) from public.product_barcodes b where b.variant_id = pv.id),
    '{}'
  ) as barcodes,
  greatest(p.updated_at, pv.updated_at) as updated_at
from public.product_variants pv
join public.products p on p.id = pv.product_id
left join public.categories c on c.id = p.category_id
left join public.units u on u.id = p.unit_id
where p.deleted_at is null and pv.deleted_at is null and p.status = 'active' and pv.status = 'active';

grant select on public.v_pos_catalog to authenticated;

-- Stock overview per variant & warehouse, flagged when below minimum.
create or replace view public.v_stock_overview
with (security_invoker = true)
as
select
  sb.tenant_id,
  sb.warehouse_id,
  w.branch_id,
  w.name as warehouse_name,
  sb.variant_id,
  p.id as product_id,
  p.name as product_name,
  pv.name as variant_name,
  pv.sku,
  sb.quantity,
  pv.min_stock,
  (sb.quantity <= pv.min_stock) as is_low,
  sb.updated_at
from public.stock_balances sb
join public.warehouses w on w.id = sb.warehouse_id
join public.product_variants pv on pv.id = sb.variant_id
join public.products p on p.id = pv.product_id
where p.deleted_at is null and pv.deleted_at is null;

grant select on public.v_stock_overview to authenticated;

-- ---------------------------------------------------------------------
-- Dashboard summary (SECURITY INVOKER: honours RLS incl. branch access)
-- ---------------------------------------------------------------------
create or replace function public.dashboard_summary(
  p_tenant uuid,
  p_from date,
  p_to date,
  p_branch uuid default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_tz text;
  v_start timestamptz;
  v_end timestamptz;
  v_result jsonb;
begin
  if not app.has_permission(p_tenant, 'dashboard.view') then
    raise exception 'Tidak memiliki izin melihat dashboard' using errcode = '42501';
  end if;
  if p_to < p_from or p_to - p_from > 366 then
    raise exception 'Rentang tanggal tidak valid (maks. 1 tahun)' using errcode = '22023';
  end if;
  select timezone into v_tz from public.store_settings where tenant_id = p_tenant;
  v_tz := coalesce(v_tz, 'Asia/Jakarta');
  v_start := (p_from::timestamp) at time zone v_tz;
  v_end := ((p_to + 1)::timestamp) at time zone v_tz;

  with s as (
    select * from public.sales
    where tenant_id = p_tenant and status <> 'voided'
      and created_at >= v_start and created_at < v_end
      and (p_branch is null or branch_id = p_branch)
  ),
  ret as (
    select coalesce(sum(r.refund_amount), 0) as refunds
    from public.sale_returns r
    where r.tenant_id = p_tenant and r.created_at >= v_start and r.created_at < v_end
      and (p_branch is null or r.branch_id = p_branch)
  ),
  totals as (
    select
      coalesce(sum(grand_total - shipping_fee - case when tax_inclusive then tax_amount else 0 end), 0)::bigint as net_sales,
      coalesce(sum(grand_total), 0)::bigint as revenue,
      count(*)::int as transactions,
      coalesce(sum(taxable_amount - case when tax_inclusive then tax_amount else 0 end - total_cost), 0)::bigint as gross_profit
    from s
  ),
  daily as (
    select to_char((created_at at time zone v_tz)::date, 'YYYY-MM-DD') as day,
           sum(grand_total)::bigint as revenue,
           sum(taxable_amount - case when tax_inclusive then tax_amount else 0 end - total_cost)::bigint as profit,
           count(*)::int as transactions
    from s group by 1 order by 1
  ),
  top_products as (
    select si.variant_id, si.product_name, si.variant_name,
           sum(si.quantity - si.returned_quantity) as quantity, sum(si.line_total)::bigint as revenue
    from public.sale_items si join s on s.id = si.sale_id
    group by 1, 2, 3 order by 4 desc limit 10
  ),
  branches as (
    select b.id as branch_id, b.name, coalesce(sum(s.grand_total), 0)::bigint as revenue, count(s.id)::int as transactions
    from public.branches b left join s on s.branch_id = b.id
    where b.tenant_id = p_tenant and (p_branch is null or b.id = p_branch)
    group by 1, 2 order by 3 desc
  ),
  cashiers as (
    select s.cashier_id, coalesce(nullif(pr.full_name, ''), 'Kasir') as name,
           count(*)::int as transactions, sum(s.grand_total)::bigint as revenue, max(s.created_at) as last_at
    from s left join public.profiles pr on pr.id = s.cashier_id
    group by 1, 2 order by 3 desc limit 10
  ),
  purchases as (
    select coalesce(sum(grand_total), 0)::bigint as total
    from public.purchases
    where tenant_id = p_tenant and status in ('received', 'partially_received')
      and order_date between p_from and p_to and (p_branch is null or branch_id = p_branch)
  ),
  ar as (
    select coalesce(sum(balance), 0)::bigint as outstanding, count(*)::int as open_count
    from public.receivables
    where tenant_id = p_tenant and status in ('open', 'partial') and (p_branch is null or branch_id = p_branch)
  ),
  low_stock as (
    select v.variant_id, v.product_name, v.variant_name, v.sku, v.quantity, v.min_stock, v.warehouse_name
    from public.v_stock_overview v
    where v.tenant_id = p_tenant and v.is_low and v.min_stock > 0 and (p_branch is null or v.branch_id = p_branch)
    order by (v.quantity - v.min_stock) asc limit 10
  )
  select jsonb_build_object(
    'revenue', t.revenue,
    'net_sales', t.net_sales,
    'transactions', t.transactions,
    'gross_profit', t.gross_profit - (select refunds from ret),
    'refunds', (select refunds from ret),
    'purchases_total', (select total from purchases),
    'receivables_outstanding', (select outstanding from ar),
    'receivables_open', (select open_count from ar),
    'daily', coalesce((select jsonb_agg(d) from daily d), '[]'::jsonb),
    'top_products', coalesce((select jsonb_agg(tp) from top_products tp), '[]'::jsonb),
    'branches', coalesce((select jsonb_agg(b) from branches b), '[]'::jsonb),
    'cashiers', coalesce((select jsonb_agg(c) from cashiers c), '[]'::jsonb),
    'low_stock', coalesce((select jsonb_agg(l) from low_stock l), '[]'::jsonb)
  ) into v_result
  from totals t;

  return v_result;
end;
$$;
revoke all on function public.dashboard_summary(uuid, date, date, uuid) from public, anon;
grant execute on function public.dashboard_summary(uuid, date, date, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Storage buckets (only when running on Supabase)
-- Paths are "<tenant_id>/<...>" and policies check membership on the
-- first path segment.
-- ---------------------------------------------------------------------
do $do$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage')
     and exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values
      ('product-images', 'product-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
      ('store-assets', 'store-assets', true, 1048576, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
    on conflict (id) do nothing;

    execute $p$
      create policy "tenant members upload product images" on storage.objects for insert to authenticated
      with check (bucket_id = 'product-images'
        and app.has_permission(((storage.foldername(name))[1])::uuid, 'products.manage'))
    $p$;
    execute $p$
      create policy "tenant members update product images" on storage.objects for update to authenticated
      using (bucket_id = 'product-images'
        and app.has_permission(((storage.foldername(name))[1])::uuid, 'products.manage'))
    $p$;
    execute $p$
      create policy "tenant members delete product images" on storage.objects for delete to authenticated
      using (bucket_id = 'product-images'
        and app.has_permission(((storage.foldername(name))[1])::uuid, 'products.manage'))
    $p$;
    execute $p$
      create policy "tenant settings upload store assets" on storage.objects for insert to authenticated
      with check (bucket_id = 'store-assets'
        and app.has_permission(((storage.foldername(name))[1])::uuid, 'settings.manage'))
    $p$;
    execute $p$
      create policy "tenant settings update store assets" on storage.objects for update to authenticated
      using (bucket_id = 'store-assets'
        and app.has_permission(((storage.foldername(name))[1])::uuid, 'settings.manage'))
    $p$;
  end if;
end
$do$;
