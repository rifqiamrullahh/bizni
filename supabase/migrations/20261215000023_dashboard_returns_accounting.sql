-- Make dashboard revenue, product sales and gross profit net of returns.
-- Returned cost is reversed only when the returned goods are restocked.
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
  return_rows as (
    select r.id, r.sale_id, r.branch_id, r.created_at, r.refund_amount, r.restock,
      coalesce(rc.returned_cost, 0)::bigint as returned_cost,
      (r.refund_amount - case when r.restock then coalesce(rc.returned_cost, 0) else 0 end)::bigint as profit_adjustment
    from public.sale_returns r
    left join lateral (
      select round(coalesce(sum(sri.quantity * si.unit_cost), 0))::bigint as returned_cost
      from public.sale_return_items sri
      join public.sale_items si
        on si.tenant_id = sri.tenant_id and si.id = sri.sale_item_id
      where sri.tenant_id = r.tenant_id and sri.sale_return_id = r.id
    ) rc on true
    where r.tenant_id = p_tenant and r.created_at >= v_start and r.created_at < v_end
      and (p_branch is null or r.branch_id = p_branch)
  ),
  ret as (
    select coalesce(sum(refund_amount), 0)::bigint as refunds,
           coalesce(sum(profit_adjustment), 0)::bigint as profit_adjustment
    from return_rows
  ),
  totals as (
    select
      coalesce(sum(grand_total - shipping_fee - case when tax_inclusive then tax_amount else 0 end), 0)::bigint as net_sales,
      coalesce(sum(grand_total), 0)::bigint as revenue,
      count(*)::int as transactions,
      coalesce(sum(taxable_amount - case when tax_inclusive then tax_amount else 0 end - total_cost), 0)::bigint as gross_profit
    from s
  ),
  daily_components as (
    select to_char((created_at at time zone v_tz)::date, 'YYYY-MM-DD') as day,
           sum(grand_total)::bigint as revenue,
           sum(taxable_amount - case when tax_inclusive then tax_amount else 0 end - total_cost)::bigint as profit,
           count(*)::int as transactions
    from s group by 1
    union all
    select to_char((created_at at time zone v_tz)::date, 'YYYY-MM-DD') as day,
           (-sum(refund_amount))::bigint as revenue,
           (-sum(profit_adjustment))::bigint as profit,
           0::int as transactions
    from return_rows group by 1
  ),
  daily as (
    select day, sum(revenue)::bigint as revenue, sum(profit)::bigint as profit,
           sum(transactions)::int as transactions
    from daily_components
    group by day order by day
  ),
  top_products as (
    select si.variant_id, si.product_name, si.variant_name,
           sum(si.quantity - si.returned_quantity) as quantity,
           (sum(si.line_total) - coalesce(sum(ret_item.refund_amount), 0))::bigint as revenue
    from public.sale_items si
    join s on s.id = si.sale_id
    left join lateral (
      select sum(sri.refund_amount)::bigint as refund_amount
      from public.sale_return_items sri
      join public.sale_returns sr
        on sr.tenant_id = sri.tenant_id and sr.id = sri.sale_return_id
      where sri.tenant_id = si.tenant_id and sri.sale_item_id = si.id
        and sr.created_at >= v_start and sr.created_at < v_end
        and (p_branch is null or sr.branch_id = p_branch)
    ) ret_item on true
    group by 1, 2, 3 order by 4 desc limit 10
  ),
  branches as (
    select b.id as branch_id, b.name,
      (coalesce(sum(s.grand_total), 0) - coalesce((
        select sum(r.refund_amount) from public.sale_returns r
        where r.tenant_id = p_tenant and r.branch_id = b.id
          and r.created_at >= v_start and r.created_at < v_end
      ), 0))::bigint as revenue,
      count(s.id)::int as transactions
    from public.branches b left join s on s.branch_id = b.id
    where b.tenant_id = p_tenant and (p_branch is null or b.id = p_branch)
    group by 1, 2 order by 3 desc
  ),
  cashiers as (
    select s.cashier_id, coalesce(nullif(pr.full_name, ''), 'Kasir') as name,
           count(*)::int as transactions,
           (sum(s.grand_total) - coalesce((
             select sum(r.refund_amount)
             from public.sale_returns r
             join public.sales rs on rs.tenant_id = r.tenant_id and rs.id = r.sale_id
             where r.tenant_id = p_tenant and rs.cashier_id = s.cashier_id
               and r.created_at >= v_start and r.created_at < v_end
               and (p_branch is null or r.branch_id = p_branch)
           ), 0))::bigint as revenue,
           max(s.created_at) as last_at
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
    'revenue', (t.revenue - (select refunds from ret)),
    'net_sales', (t.net_sales - (select refunds from ret)),
    'transactions', t.transactions,
    'gross_profit', (t.gross_profit - (select profit_adjustment from ret)),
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
