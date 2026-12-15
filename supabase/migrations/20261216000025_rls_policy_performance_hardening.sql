-- Bizni — 0025 RLS policy performance hardening.
-- Evaluate auth.uid() once per statement rather than once per row.
do $$
declare
  p record;
  v_using text;
  v_check text;
  v_sql text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') like '%auth.uid()%'
        or coalesce(with_check, '') like '%auth.uid()%')
  loop
    v_using := case when p.qual is null then null
      else replace(p.qual, 'auth.uid()', '(select auth.uid())') end;
    v_check := case when p.with_check is null then null
      else replace(p.with_check, 'auth.uid()', '(select auth.uid())') end;
    v_sql := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    if v_using is not null then
      v_sql := v_sql || format(' using (%s)', v_using);
    end if;
    if v_check is not null then
      v_sql := v_sql || format(' with check (%s)', v_check);
    end if;
    execute v_sql;
  end loop;
end;
$$;

-- Keep SELECT authorization in its dedicated policy. A FOR ALL write policy
-- also applies to SELECT and causes an unnecessary second permissive policy.
drop policy if exists purchase_items_write on public.purchase_items;
create policy purchase_items_insert on public.purchase_items
  for insert to authenticated
  with check (
    app.has_permission(tenant_id, 'purchases.manage')
    and received_quantity = 0
    and exists (
      select 1 from public.purchases p
      where p.id = purchase_id and p.status in ('draft', 'ordered')
    )
  );
create policy purchase_items_update on public.purchase_items
  for update to authenticated
  using (
    app.has_permission(tenant_id, 'purchases.manage')
    and exists (
      select 1 from public.purchases p
      where p.id = purchase_id and p.status in ('draft', 'ordered')
    )
  )
  with check (
    app.has_permission(tenant_id, 'purchases.manage')
    and received_quantity = 0
    and exists (
      select 1 from public.purchases p
      where p.id = purchase_id and p.status in ('draft', 'ordered')
    )
  );
create policy purchase_items_delete on public.purchase_items
  for delete to authenticated
  using (
    app.has_permission(tenant_id, 'purchases.manage')
    and exists (
      select 1 from public.purchases p
      where p.id = purchase_id and p.status in ('draft', 'ordered')
    )
  );
