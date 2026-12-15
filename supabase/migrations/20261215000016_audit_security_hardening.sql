-- =====================================================================
-- Bizni — 0016 Audit security hardening
-- Branch-scoped reads, notification column restrictions, helper ACLs.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Branch-scoped inventory and purchasing reads
-- ---------------------------------------------------------------------
drop policy if exists stock_balances_select on public.stock_balances;
create policy stock_balances_select on public.stock_balances
for select to authenticated
using (
  app.has_permission(tenant_id, 'inventory.view')
  and exists (
    select 1 from public.warehouses w
    where w.tenant_id = stock_balances.tenant_id
      and w.id = stock_balances.warehouse_id
      and app.can_access_branch(w.tenant_id, w.branch_id)
  )
);

drop policy if exists stock_opnames_select on public.stock_opnames;
create policy stock_opnames_select on public.stock_opnames
for select to authenticated
using (
  app.has_permission(tenant_id, 'inventory.view')
  and app.can_access_branch(tenant_id, branch_id)
);

drop policy if exists stock_opname_items_select on public.stock_opname_items;
create policy stock_opname_items_select on public.stock_opname_items
for select to authenticated
using (
  app.has_permission(tenant_id, 'inventory.view')
  and exists (
    select 1 from public.stock_opnames o
    where o.tenant_id = stock_opname_items.tenant_id
      and o.id = stock_opname_items.opname_id
      and app.can_access_branch(o.tenant_id, o.branch_id)
  )
);

drop policy if exists stock_transfers_select on public.stock_transfers;
create policy stock_transfers_select on public.stock_transfers
for select to authenticated
using (
  app.has_permission(tenant_id, 'inventory.view')
  and (
    app.can_access_branch(tenant_id, from_branch_id)
    or app.can_access_branch(tenant_id, to_branch_id)
  )
);

drop policy if exists stock_transfer_items_select on public.stock_transfer_items;
create policy stock_transfer_items_select on public.stock_transfer_items
for select to authenticated
using (
  app.has_permission(tenant_id, 'inventory.view')
  and exists (
    select 1 from public.stock_transfers s
    where s.tenant_id = stock_transfer_items.tenant_id
      and s.id = stock_transfer_items.transfer_id
      and (
        app.can_access_branch(s.tenant_id, s.from_branch_id)
        or app.can_access_branch(s.tenant_id, s.to_branch_id)
      )
  )
);

drop policy if exists purchases_select on public.purchases;
create policy purchases_select on public.purchases
for select to authenticated
using (
  app.has_permission(tenant_id, 'purchases.view')
  and app.can_access_branch(tenant_id, branch_id)
);

drop policy if exists purchase_items_select on public.purchase_items;
create policy purchase_items_select on public.purchase_items
for select to authenticated
using (
  app.has_permission(tenant_id, 'purchases.view')
  and exists (
    select 1 from public.purchases p
    where p.tenant_id = purchase_items.tenant_id
      and p.id = purchase_items.purchase_id
      and app.can_access_branch(p.tenant_id, p.branch_id)
  )
);

drop policy if exists purchase_payments_select on public.purchase_payments;
create policy purchase_payments_select on public.purchase_payments
for select to authenticated
using (
  app.has_permission(tenant_id, 'purchases.view')
  and exists (
    select 1 from public.purchases p
    where p.tenant_id = purchase_payments.tenant_id
      and p.id = purchase_payments.purchase_id
      and app.can_access_branch(p.tenant_id, p.branch_id)
  )
);

drop policy if exists purchase_returns_select on public.purchase_returns;
create policy purchase_returns_select on public.purchase_returns
for select to authenticated
using (
  app.has_permission(tenant_id, 'purchases.view')
  and exists (
    select 1 from public.purchases p
    where p.tenant_id = purchase_returns.tenant_id
      and p.id = purchase_returns.purchase_id
      and app.can_access_branch(p.tenant_id, p.branch_id)
  )
);

drop policy if exists purchase_return_items_select on public.purchase_return_items;
create policy purchase_return_items_select on public.purchase_return_items
for select to authenticated
using (
  app.has_permission(tenant_id, 'purchases.view')
  and exists (
    select 1
    from public.purchase_returns r
    join public.purchases p
      on p.tenant_id = r.tenant_id and p.id = r.purchase_id
    where r.tenant_id = purchase_return_items.tenant_id
      and r.id = purchase_return_items.purchase_return_id
      and app.can_access_branch(p.tenant_id, p.branch_id)
  )
);

-- ---------------------------------------------------------------------
-- Branch-scoped receivables and cash reads
-- ---------------------------------------------------------------------
drop policy if exists receivable_payments_select on public.receivable_payments;
create policy receivable_payments_select on public.receivable_payments
for select to authenticated
using (
  app.has_permission(tenant_id, 'receivables.view')
  and exists (
    select 1 from public.receivables r
    where r.tenant_id = receivable_payments.tenant_id
      and r.id = receivable_payments.receivable_id
      and app.can_access_branch(r.tenant_id, r.branch_id)
  )
);

drop policy if exists receivable_reminders_select on public.receivable_reminders;
create policy receivable_reminders_select on public.receivable_reminders
for select to authenticated
using (
  app.has_permission(tenant_id, 'receivables.view')
  and exists (
    select 1 from public.receivables r
    where r.tenant_id = receivable_reminders.tenant_id
      and r.id = receivable_reminders.receivable_id
      and app.can_access_branch(r.tenant_id, r.branch_id)
  )
);

drop policy if exists cash_sessions_select on public.cash_sessions;
create policy cash_sessions_select on public.cash_sessions
for select to authenticated
using (
  app.is_tenant_member(tenant_id)
  and (cashier_id = auth.uid() or app.has_permission(tenant_id, 'cash.manage'))
  and app.can_access_branch(tenant_id, branch_id)
);

drop policy if exists cash_movements_select on public.cash_movements;
create policy cash_movements_select on public.cash_movements
for select to authenticated
using (
  app.is_tenant_member(tenant_id)
  and (created_by = auth.uid() or app.has_permission(tenant_id, 'cash.manage'))
  and exists (
    select 1 from public.cash_sessions s
    where s.tenant_id = cash_movements.tenant_id
      and s.id = cash_movements.cash_session_id
      and app.can_access_branch(s.tenant_id, s.branch_id)
  )
);

-- Held carts are explicitly documented as per-cashier carts.
drop policy if exists held_sales_select on public.held_sales;
create policy held_sales_select on public.held_sales
for select to authenticated
using (
  app.has_permission(tenant_id, 'pos.access')
  and app.can_access_branch(tenant_id, branch_id)
  and (cashier_id = auth.uid() or app.has_permission(tenant_id, 'cash.manage'))
);

drop policy if exists held_sales_delete on public.held_sales;
create policy held_sales_delete on public.held_sales
for delete to authenticated
using (
  app.has_permission(tenant_id, 'pos.access')
  and app.can_access_branch(tenant_id, branch_id)
  and cashier_id = auth.uid()
);

-- ---------------------------------------------------------------------
-- Notification content is immutable to clients. A user can only change
-- read_at on a notification addressed specifically to that user.
-- Tenant-wide notifications remain visible but cannot be marked read
-- through this legacy shared read_at column.
-- ---------------------------------------------------------------------
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
for update to authenticated
using (
  app.is_tenant_member(tenant_id)
  and user_id = auth.uid()
)
with check (
  app.is_tenant_member(tenant_id)
  and user_id = auth.uid()
);

revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------------------------------------------------------------------
-- Do not expose arbitrary-user permission/branch lookup helpers as an
-- authenticated oracle. RLS-facing wrappers continue to use auth.uid().
-- ---------------------------------------------------------------------
revoke execute on function app.user_has_permission(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function app.user_can_access_branch(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function app.has_permission(uuid, text) to authenticated;
grant execute on function app.can_access_branch(uuid, uuid) to authenticated;
grant execute on function app.is_tenant_member(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Apply the same branch boundary to draft writes (not only SELECT).
-- ---------------------------------------------------------------------
drop policy if exists purchases_insert on public.purchases;
create policy purchases_insert on public.purchases
for insert to authenticated
with check (
  app.has_permission(tenant_id, 'purchases.manage')
  and app.can_access_branch(tenant_id, branch_id)
  and status in ('draft', 'ordered')
  and paid_amount = 0
);

drop policy if exists purchases_update on public.purchases;
create policy purchases_update on public.purchases
for update to authenticated
using (
  app.has_permission(tenant_id, 'purchases.manage')
  and app.can_access_branch(tenant_id, branch_id)
  and status in ('draft', 'ordered')
)
with check (
  app.has_permission(tenant_id, 'purchases.manage')
  and app.can_access_branch(tenant_id, branch_id)
  and status in ('draft', 'ordered', 'canceled')
  and received_at is null
);

drop policy if exists purchase_items_write on public.purchase_items;
create policy purchase_items_write on public.purchase_items
for all to authenticated
using (
  app.has_permission(tenant_id, 'purchases.manage')
  and exists (
    select 1 from public.purchases p
    where p.tenant_id = purchase_items.tenant_id
      and p.id = purchase_id
      and p.status in ('draft', 'ordered')
      and app.can_access_branch(p.tenant_id, p.branch_id)
  )
)
with check (
  app.has_permission(tenant_id, 'purchases.manage')
  and received_quantity = 0
  and exists (
    select 1 from public.purchases p
    where p.tenant_id = purchase_items.tenant_id
      and p.id = purchase_id
      and p.status in ('draft', 'ordered')
      and app.can_access_branch(p.tenant_id, p.branch_id)
  )
);

drop policy if exists stock_opnames_update on public.stock_opnames;
create policy stock_opnames_update on public.stock_opnames
for update to authenticated
using (
  app.has_permission(tenant_id, 'inventory.manage')
  and app.can_access_branch(tenant_id, branch_id)
  and status = 'draft'
)
with check (
  app.has_permission(tenant_id, 'inventory.manage')
  and app.can_access_branch(tenant_id, branch_id)
  and status in ('draft', 'canceled')
);

drop policy if exists stock_opname_items_write on public.stock_opname_items;
create policy stock_opname_items_write on public.stock_opname_items
for all to authenticated
using (
  app.has_permission(tenant_id, 'inventory.manage')
  and exists (
    select 1 from public.stock_opnames o
    where o.tenant_id = stock_opname_items.tenant_id
      and o.id = opname_id
      and o.status = 'draft'
      and app.can_access_branch(o.tenant_id, o.branch_id)
  )
)
with check (
  app.has_permission(tenant_id, 'inventory.manage')
  and exists (
    select 1 from public.stock_opnames o
    where o.tenant_id = stock_opname_items.tenant_id
      and o.id = opname_id
      and o.status = 'draft'
      and app.can_access_branch(o.tenant_id, o.branch_id)
  )
);

drop policy if exists stock_transfers_insert on public.stock_transfers;
create policy stock_transfers_insert on public.stock_transfers
for insert to authenticated
with check (
  app.has_permission(tenant_id, 'inventory.manage')
  and app.can_access_branch(tenant_id, from_branch_id)
  and app.can_access_branch(tenant_id, to_branch_id)
  and status = 'draft'
);

drop policy if exists stock_transfers_update on public.stock_transfers;
create policy stock_transfers_update on public.stock_transfers
for update to authenticated
using (
  app.has_permission(tenant_id, 'inventory.manage')
  and app.can_access_branch(tenant_id, from_branch_id)
  and app.can_access_branch(tenant_id, to_branch_id)
  and status = 'draft'
)
with check (
  app.has_permission(tenant_id, 'inventory.manage')
  and app.can_access_branch(tenant_id, from_branch_id)
  and app.can_access_branch(tenant_id, to_branch_id)
  and status in ('draft', 'canceled')
);

drop policy if exists stock_transfer_items_write on public.stock_transfer_items;
create policy stock_transfer_items_write on public.stock_transfer_items
for all to authenticated
using (
  app.has_permission(tenant_id, 'inventory.manage')
  and exists (
    select 1 from public.stock_transfers s
    where s.tenant_id = stock_transfer_items.tenant_id
      and s.id = transfer_id
      and s.status = 'draft'
      and app.can_access_branch(s.tenant_id, s.from_branch_id)
      and app.can_access_branch(s.tenant_id, s.to_branch_id)
  )
)
with check (
  app.has_permission(tenant_id, 'inventory.manage')
  and received_quantity is null
  and exists (
    select 1 from public.stock_transfers s
    where s.tenant_id = stock_transfer_items.tenant_id
      and s.id = transfer_id
      and s.status = 'draft'
      and app.can_access_branch(s.tenant_id, s.from_branch_id)
      and app.can_access_branch(s.tenant_id, s.to_branch_id)
  )
);

drop policy if exists receivable_reminders_insert on public.receivable_reminders;
create policy receivable_reminders_insert on public.receivable_reminders
for insert to authenticated
with check (
  app.has_permission(tenant_id, 'receivables.manage')
  and sent_by = auth.uid()
  and exists (
    select 1 from public.receivables r
    where r.tenant_id = receivable_reminders.tenant_id
      and r.id = receivable_id
      and app.can_access_branch(r.tenant_id, r.branch_id)
  )
);
