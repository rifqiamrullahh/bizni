-- =====================================================================
-- KasirPro — 0009 Row Level Security
-- Principle: deny by default. Every public table has RLS enabled.
--  * Reference/config tables: members read, permission holders write.
--  * Ledger & financial tables: members (with permission) read ONLY.
--    Writes happen exclusively inside SECURITY DEFINER RPCs executed
--    by the server (service_role) after validation.
-- =====================================================================

-- Enable RLS on every table in public.
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    -- ENABLE (not FORCE): clients are never table owners so RLS always applies
    -- to them, while SECURITY DEFINER RPCs owned by the migration role keep
    -- working regardless of whether that role has BYPASSRLS.
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

-- service_role (server only) bypasses RLS in Supabase. Locally we mirror that.
-- Supabase grants table privileges to anon/authenticated by default; RLS gates rows.

-- ---------------------------------------------------------------------
-- Generic policy generators
-- ---------------------------------------------------------------------
create or replace function app.create_member_read_policy(p_table text, p_permission text default null)
returns void
language plpgsql
as $$
begin
  execute format(
    'create policy %I on public.%I for select to authenticated using (%s)',
    p_table || '_select', p_table,
    case when p_permission is null
      then 'app.is_tenant_member(tenant_id)'
      else format('app.has_permission(tenant_id, %L)', p_permission)
    end
  );
end;
$$;

create or replace function app.create_permission_write_policies(p_table text, p_permission text)
returns void
language plpgsql
as $$
begin
  execute format('create policy %I on public.%I for insert to authenticated with check (app.has_permission(tenant_id, %L))',
    p_table || '_insert', p_table, p_permission);
  execute format('create policy %I on public.%I for update to authenticated using (app.has_permission(tenant_id, %L)) with check (app.has_permission(tenant_id, %L))',
    p_table || '_update', p_table, p_permission, p_permission);
  execute format('create policy %I on public.%I for delete to authenticated using (app.has_permission(tenant_id, %L))',
    p_table || '_delete', p_table, p_permission);
end;
$$;

-- Config / master data: member read + permission write
select app.create_member_read_policy(t), app.create_permission_write_policies(t, p)
from (values
  ('categories', 'products.manage'),
  ('brands', 'products.manage'),
  ('units', 'products.manage'),
  ('products', 'products.manage'),
  ('product_variants', 'products.manage'),
  ('product_barcodes', 'products.manage'),
  ('branch_products', 'products.manage'),
  ('memberships', 'loyalty.manage'),
  ('loyalty_rules', 'loyalty.manage'),
  ('payment_methods', 'settings.manage'),
  ('store_settings', 'settings.manage'),
  ('receipt_templates', 'settings.manage'),
  ('warehouses', 'branches.manage')
) as v(t, p);

-- Branches: member read, write with branches.manage (inserts go through API to enforce plan limits)
select app.create_member_read_policy('branches');
create policy branches_update on public.branches for update to authenticated
  using (app.has_permission(tenant_id, 'branches.manage'))
  with check (app.has_permission(tenant_id, 'branches.manage'));

-- Customers: members read; cashiers may create (customers.create) at POS; manage for update/delete
select app.create_member_read_policy('customers');
create policy customers_insert on public.customers for insert to authenticated
  with check (app.has_permission(tenant_id, 'customers.create') or app.has_permission(tenant_id, 'customers.manage'));
create policy customers_update on public.customers for update to authenticated
  using (app.has_permission(tenant_id, 'customers.manage'))
  with check (app.has_permission(tenant_id, 'customers.manage'));
-- (points_balance / total_spent are protected by trigger below)

-- Suppliers: purchases permission
select app.create_member_read_policy('suppliers', 'purchases.view');
select app.create_permission_write_policies('suppliers', 'purchases.manage');

-- Draft documents (status transitions to confirmed/received happen in RPC)
select app.create_member_read_policy('purchases', 'purchases.view');
select app.create_member_read_policy('purchase_items', 'purchases.view');
create policy purchases_insert on public.purchases for insert to authenticated
  with check (app.has_permission(tenant_id, 'purchases.manage') and status in ('draft', 'ordered') and paid_amount = 0);
create policy purchases_update on public.purchases for update to authenticated
  using (app.has_permission(tenant_id, 'purchases.manage') and status in ('draft', 'ordered'))
  with check (app.has_permission(tenant_id, 'purchases.manage') and status in ('draft', 'ordered', 'canceled') and received_at is null);
create policy purchase_items_write on public.purchase_items for all to authenticated
  using (app.has_permission(tenant_id, 'purchases.manage')
         and exists (select 1 from public.purchases p where p.id = purchase_id and p.status in ('draft', 'ordered')))
  with check (app.has_permission(tenant_id, 'purchases.manage') and received_quantity = 0
         and exists (select 1 from public.purchases p where p.id = purchase_id and p.status in ('draft', 'ordered')));

select app.create_member_read_policy('stock_opnames', 'inventory.view');
select app.create_member_read_policy('stock_opname_items', 'inventory.view');
create policy stock_opnames_insert on public.stock_opnames for insert to authenticated
  with check (app.has_permission(tenant_id, 'inventory.manage') and status = 'draft' and app.can_access_branch(tenant_id, branch_id));
create policy stock_opnames_update on public.stock_opnames for update to authenticated
  using (app.has_permission(tenant_id, 'inventory.manage') and status = 'draft')
  with check (app.has_permission(tenant_id, 'inventory.manage') and status in ('draft', 'canceled'));
create policy stock_opname_items_write on public.stock_opname_items for all to authenticated
  using (app.has_permission(tenant_id, 'inventory.manage')
         and exists (select 1 from public.stock_opnames o where o.id = opname_id and o.status = 'draft'))
  with check (app.has_permission(tenant_id, 'inventory.manage')
         and exists (select 1 from public.stock_opnames o where o.id = opname_id and o.status = 'draft'));

select app.create_member_read_policy('stock_transfers', 'inventory.view');
select app.create_member_read_policy('stock_transfer_items', 'inventory.view');
create policy stock_transfers_insert on public.stock_transfers for insert to authenticated
  with check (app.has_permission(tenant_id, 'inventory.manage') and status = 'draft' and app.can_access_branch(tenant_id, from_branch_id));
create policy stock_transfers_update on public.stock_transfers for update to authenticated
  using (app.has_permission(tenant_id, 'inventory.manage') and status = 'draft')
  with check (app.has_permission(tenant_id, 'inventory.manage') and status in ('draft', 'canceled'));
create policy stock_transfer_items_write on public.stock_transfer_items for all to authenticated
  using (app.has_permission(tenant_id, 'inventory.manage')
         and exists (select 1 from public.stock_transfers s where s.id = transfer_id and s.status = 'draft'))
  with check (app.has_permission(tenant_id, 'inventory.manage') and received_quantity is null
         and exists (select 1 from public.stock_transfers s where s.id = transfer_id and s.status = 'draft'));

-- Ledgers: read-only for clients
create policy stock_balances_select on public.stock_balances for select to authenticated
  using (app.is_tenant_member(tenant_id));
create policy stock_movements_select on public.stock_movements for select to authenticated
  using (app.has_permission(tenant_id, 'inventory.view') and app.can_access_branch(tenant_id, branch_id));

create policy sales_select on public.sales for select to authenticated
  using (app.has_permission(tenant_id, 'sales.view') and app.can_access_branch(tenant_id, branch_id));
create policy sale_items_select on public.sale_items for select to authenticated
  using (app.is_tenant_member(tenant_id) and exists (select 1 from public.sales s where s.id = sale_id));
create policy sale_payments_select on public.sale_payments for select to authenticated
  using (app.is_tenant_member(tenant_id) and exists (select 1 from public.sales s where s.id = sale_id));
create policy sale_discounts_select on public.sale_discounts for select to authenticated
  using (app.is_tenant_member(tenant_id) and exists (select 1 from public.sales s where s.id = sale_id));
create policy sale_returns_select on public.sale_returns for select to authenticated
  using (app.has_permission(tenant_id, 'sales.view') and app.can_access_branch(tenant_id, branch_id));
create policy sale_return_items_select on public.sale_return_items for select to authenticated
  using (app.is_tenant_member(tenant_id) and exists (select 1 from public.sale_returns r where r.id = sale_return_id));

create policy receivables_select on public.receivables for select to authenticated
  using (app.has_permission(tenant_id, 'receivables.view') and app.can_access_branch(tenant_id, branch_id));
create policy receivable_payments_select on public.receivable_payments for select to authenticated
  using (app.has_permission(tenant_id, 'receivables.view'));
select app.create_member_read_policy('receivable_reminders', 'receivables.view');
create policy receivable_reminders_insert on public.receivable_reminders for insert to authenticated
  with check (app.has_permission(tenant_id, 'receivables.manage') and sent_by = auth.uid());

select app.create_member_read_policy('loyalty_transactions');
select app.create_member_read_policy('loyalty_redemptions');
select app.create_member_read_policy('purchase_payments', 'purchases.view');
select app.create_member_read_policy('purchase_returns', 'purchases.view');
select app.create_member_read_policy('purchase_return_items', 'purchases.view');

create policy cash_sessions_select on public.cash_sessions for select to authenticated
  using (app.is_tenant_member(tenant_id) and (cashier_id = auth.uid() or app.has_permission(tenant_id, 'cash.manage')));
create policy cash_movements_select on public.cash_movements for select to authenticated
  using (app.is_tenant_member(tenant_id) and (created_by = auth.uid() or app.has_permission(tenant_id, 'cash.manage')));

-- Held (parked) carts: own carts, within accessible branch
create policy held_sales_select on public.held_sales for select to authenticated
  using (app.has_permission(tenant_id, 'pos.access') and app.can_access_branch(tenant_id, branch_id));
create policy held_sales_insert on public.held_sales for insert to authenticated
  with check (app.has_permission(tenant_id, 'pos.access') and app.can_access_branch(tenant_id, branch_id) and cashier_id = auth.uid());
create policy held_sales_delete on public.held_sales for delete to authenticated
  using (app.has_permission(tenant_id, 'pos.access') and app.can_access_branch(tenant_id, branch_id));

-- Sync bookkeeping
select app.create_member_read_policy('sync_devices');
select app.create_member_read_policy('sync_events', 'settings.manage');

-- Notifications: members see tenant-wide + own; may mark as read
create policy notifications_select on public.notifications for select to authenticated
  using (app.is_tenant_member(tenant_id) and (user_id is null or user_id = auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (app.is_tenant_member(tenant_id) and (user_id is null or user_id = auth.uid()))
  with check (app.is_tenant_member(tenant_id) and (user_id is null or user_id = auth.uid()));

-- Audit logs: read with audit.view
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (tenant_id is not null and app.has_permission(tenant_id, 'audit.view'));

-- ---------------------------------------------------------------------
-- Tenancy / RBAC tables
-- ---------------------------------------------------------------------
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1 from public.tenant_users me
      join public.tenant_users other on other.tenant_id = me.tenant_id
      where me.user_id = auth.uid() and me.status = 'active' and other.user_id = profiles.id
    )
  );
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy plans_select on public.plans for select to authenticated, anon using (is_active);

create policy tenants_select on public.tenants for select to authenticated
  using (exists (select 1 from public.tenant_users tu where tu.tenant_id = tenants.id and tu.user_id = auth.uid() and tu.status = 'active'));
create policy tenants_update on public.tenants for update to authenticated
  using (app.has_permission(id, 'settings.manage')) with check (app.has_permission(id, 'settings.manage'));

create policy subscriptions_select on public.subscriptions for select to authenticated
  using (app.is_tenant_member(tenant_id)
         or exists (select 1 from public.tenant_users tu where tu.tenant_id = subscriptions.tenant_id and tu.user_id = auth.uid()));
select app.create_member_read_policy('subscription_payments', 'settings.manage');

create policy permissions_select on public.permissions for select to authenticated using (true);
select app.create_member_read_policy('roles');
create policy roles_insert on public.roles for insert to authenticated
  with check (app.has_permission(tenant_id, 'roles.manage') and not is_owner and not is_system);
create policy roles_update on public.roles for update to authenticated
  using (app.has_permission(tenant_id, 'roles.manage') and not is_owner)
  with check (app.has_permission(tenant_id, 'roles.manage') and not is_owner);
create policy roles_delete on public.roles for delete to authenticated
  using (app.has_permission(tenant_id, 'roles.manage') and not is_system);

select app.create_member_read_policy('role_permissions');
create policy role_permissions_insert on public.role_permissions for insert to authenticated
  with check (app.has_permission(tenant_id, 'roles.manage')
              and not exists (select 1 from public.roles r where r.id = role_id and r.is_owner));
create policy role_permissions_delete on public.role_permissions for delete to authenticated
  using (app.has_permission(tenant_id, 'roles.manage')
         and not exists (select 1 from public.roles r where r.id = role_id and r.is_owner));

-- tenant_users / branch access: read for members; writes ONLY via server RPC (prevents escalation to owner)
select app.create_member_read_policy('tenant_users');
select app.create_member_read_policy('tenant_user_branches');
select app.create_member_read_policy('tenant_invitations', 'users.manage');

-- Tables with NO client policies (server-only): invoice_sequences, idempotency_keys

-- ---------------------------------------------------------------------
-- Column guards for client-writable tables
-- ---------------------------------------------------------------------
create or replace function app.guard_customer_aggregates()
returns trigger
language plpgsql
as $$
begin
  if app.is_trusted_writer() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.points_balance := 0;
    new.total_spent := 0;
  elsif (new.points_balance, new.total_spent) is distinct from (old.points_balance, old.total_spent) then
    raise exception 'Poin dan total belanja hanya dapat berubah melalui transaksi';
  end if;
  return new;
end;
$$;
create trigger trg_customers_guard before insert or update on public.customers
  for each row execute function app.guard_customer_aggregates();

create or replace function app.guard_tenant_status()
returns trigger
language plpgsql
as $$
begin
  if (new.status, new.owner_id, new.slug) is distinct from (old.status, old.owner_id, old.slug)
     and not app.is_trusted_writer() then
    raise exception 'Status, pemilik, dan slug tenant hanya dapat diubah oleh platform';
  end if;
  return new;
end;
$$;
create trigger trg_tenants_guard before update on public.tenants
  for each row execute function app.guard_tenant_status();
