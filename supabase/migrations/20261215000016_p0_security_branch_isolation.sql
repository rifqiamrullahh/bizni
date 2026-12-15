-- P0 remediation: branch-scoped reads and server-side discount review.
-- Existing tenant membership/permission policies are tightened for branch data.

drop policy if exists stock_balances_select on public.stock_balances;
create policy stock_balances_select on public.stock_balances for select to authenticated
  using (
    app.has_permission(tenant_id, 'inventory.view')
    and exists (
      select 1 from public.warehouses w
      where w.id = warehouse_id and w.tenant_id = stock_balances.tenant_id
        and app.can_access_branch(w.tenant_id, w.branch_id)
    )
  );

drop policy if exists stock_opnames_select on public.stock_opnames;
create policy stock_opnames_select on public.stock_opnames for select to authenticated
  using (app.has_permission(tenant_id, 'inventory.view') and app.can_access_branch(tenant_id, branch_id));
drop policy if exists stock_opname_items_select on public.stock_opname_items;
create policy stock_opname_items_select on public.stock_opname_items for select to authenticated
  using (
    app.has_permission(tenant_id, 'inventory.view')
    and exists (
      select 1 from public.stock_opnames o
      where o.id = opname_id and o.tenant_id = stock_opname_items.tenant_id
        and app.can_access_branch(o.tenant_id, o.branch_id)
    )
  );

drop policy if exists stock_transfers_select on public.stock_transfers;
create policy stock_transfers_select on public.stock_transfers for select to authenticated
  using (
    app.has_permission(tenant_id, 'inventory.view')
    and (app.can_access_branch(tenant_id, from_branch_id) or app.can_access_branch(tenant_id, to_branch_id))
  );
drop policy if exists stock_transfer_items_select on public.stock_transfer_items;
create policy stock_transfer_items_select on public.stock_transfer_items for select to authenticated
  using (
    app.has_permission(tenant_id, 'inventory.view')
    and exists (
      select 1 from public.stock_transfers s
      where s.id = transfer_id and s.tenant_id = stock_transfer_items.tenant_id
        and (app.can_access_branch(s.tenant_id, s.from_branch_id) or app.can_access_branch(s.tenant_id, s.to_branch_id))
    )
  );

drop policy if exists purchases_select on public.purchases;
create policy purchases_select on public.purchases for select to authenticated
  using (app.has_permission(tenant_id, 'purchases.view') and app.can_access_branch(tenant_id, branch_id));
drop policy if exists purchase_items_select on public.purchase_items;
create policy purchase_items_select on public.purchase_items for select to authenticated
  using (
    app.has_permission(tenant_id, 'purchases.view')
    and exists (
      select 1 from public.purchases p
      where p.id = purchase_id and p.tenant_id = purchase_items.tenant_id
        and app.can_access_branch(p.tenant_id, p.branch_id)
    )
  );
drop policy if exists purchase_payments_select on public.purchase_payments;
create policy purchase_payments_select on public.purchase_payments for select to authenticated
  using (
    app.has_permission(tenant_id, 'purchases.view')
    and exists (
      select 1 from public.purchases p
      where p.id = purchase_id and p.tenant_id = purchase_payments.tenant_id
        and app.can_access_branch(p.tenant_id, p.branch_id)
    )
  );
drop policy if exists purchase_returns_select on public.purchase_returns;
create policy purchase_returns_select on public.purchase_returns for select to authenticated
  using (
    app.has_permission(tenant_id, 'purchases.view')
    and exists (
      select 1 from public.warehouses w
      where w.id = warehouse_id and w.tenant_id = purchase_returns.tenant_id
        and app.can_access_branch(w.tenant_id, w.branch_id)
    )
  );
drop policy if exists purchase_return_items_select on public.purchase_return_items;
create policy purchase_return_items_select on public.purchase_return_items for select to authenticated
  using (
    app.has_permission(tenant_id, 'purchases.view')
    and exists (
      select 1 from public.purchase_returns r
      join public.warehouses w on w.id = r.warehouse_id and w.tenant_id = r.tenant_id
      where r.id = purchase_return_id and r.tenant_id = purchase_return_items.tenant_id
        and app.can_access_branch(w.tenant_id, w.branch_id)
    )
  );

drop policy if exists receivable_payments_select on public.receivable_payments;
create policy receivable_payments_select on public.receivable_payments for select to authenticated
  using (
    app.has_permission(tenant_id, 'receivables.view')
    and exists (
      select 1 from public.receivables r
      where r.id = receivable_id and r.tenant_id = receivable_payments.tenant_id
        and app.can_access_branch(r.tenant_id, r.branch_id)
    )
  );
drop policy if exists receivable_reminders_select on public.receivable_reminders;
create policy receivable_reminders_select on public.receivable_reminders for select to authenticated
  using (
    app.has_permission(tenant_id, 'receivables.view')
    and exists (
      select 1 from public.receivables r
      where r.id = receivable_id and r.tenant_id = receivable_reminders.tenant_id
        and app.can_access_branch(r.tenant_id, r.branch_id)
    )
  );

drop policy if exists cash_sessions_select on public.cash_sessions;
create policy cash_sessions_select on public.cash_sessions for select to authenticated
  using (
    app.is_tenant_member(tenant_id)
    and app.can_access_branch(tenant_id, branch_id)
    and (cashier_id = auth.uid() or app.has_permission(tenant_id, 'cash.manage'))
  );
drop policy if exists cash_movements_select on public.cash_movements;
create policy cash_movements_select on public.cash_movements for select to authenticated
  using (
    app.is_tenant_member(tenant_id)
    and (created_by = auth.uid() or app.has_permission(tenant_id, 'cash.manage'))
    and exists (
      select 1 from public.cash_sessions cs
      where cs.id = cash_session_id and cs.tenant_id = cash_movements.tenant_id
        and app.can_access_branch(cs.tenant_id, cs.branch_id)
    )
  );

drop policy if exists held_sales_delete on public.held_sales;
create policy held_sales_delete on public.held_sales for delete to authenticated
  using (
    app.has_permission(tenant_id, 'pos.access')
    and app.can_access_branch(tenant_id, branch_id)
    and cashier_id = auth.uid()
  );

-- Enforce discount policy on the server-side insert path. Offline transactions
-- exceeding the cashier limit are retained but explicitly flagged for review.
create or replace function app.guard_sale_discount_limit()
returns trigger
language plpgsql
security definer
set search_path = public, app
as $$
declare
  v_max_bp integer;
  v_discount_bp numeric;
begin
  select max_cashier_discount_bp into v_max_bp
  from public.store_settings where tenant_id = new.tenant_id;

  if v_max_bp is null or new.subtotal <= 0 then
    return new;
  end if;

  v_discount_bp := round(
    ((new.item_discount_total + new.transaction_discount)::numeric * 10000) / new.subtotal
  );

  if v_discount_bp > v_max_bp
     and not app.user_has_permission(new.cashier_id, new.tenant_id, 'sales.discount') then
    if new.source = 'offline' then
      new.needs_review := true;
      new.review_reason := concat_ws(
        '; ',
        nullif(new.review_reason, ''),
        'Diskon offline melebihi batas kasir; perlu persetujuan manager'
      );
    else
      raise exception 'Diskon melebihi batas kasir (%)', v_max_bp
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;
revoke all on function app.guard_sale_discount_limit() from public, anon, authenticated;
drop trigger if exists trg_sales_discount_limit on public.sales;
create trigger trg_sales_discount_limit
  before insert on public.sales
  for each row execute function app.guard_sale_discount_limit();
