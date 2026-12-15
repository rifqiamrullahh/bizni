-- Tighten write policies for branch-owned drafts and reminders.
drop policy if exists purchases_insert on public.purchases;
create policy purchases_insert on public.purchases for insert to authenticated
  with check (
    app.has_permission(tenant_id, 'purchases.manage')
    and app.can_access_branch(tenant_id, branch_id)
    and status in ('draft', 'ordered')
    and paid_amount = 0
  );

drop policy if exists purchases_update on public.purchases;
create policy purchases_update on public.purchases for update to authenticated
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
create policy purchase_items_write on public.purchase_items for all to authenticated
  using (
    app.has_permission(tenant_id, 'purchases.manage')
    and exists (
      select 1 from public.purchases p
      where p.id = purchase_id and p.tenant_id = purchase_items.tenant_id
        and p.status in ('draft', 'ordered')
        and app.can_access_branch(p.tenant_id, p.branch_id)
    )
  )
  with check (
    app.has_permission(tenant_id, 'purchases.manage')
    and received_quantity = 0
    and exists (
      select 1 from public.purchases p
      where p.id = purchase_id and p.tenant_id = purchase_items.tenant_id
        and p.status in ('draft', 'ordered')
        and app.can_access_branch(p.tenant_id, p.branch_id)
    )
  );

drop policy if exists stock_opnames_update on public.stock_opnames;
create policy stock_opnames_update on public.stock_opnames for update to authenticated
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
create policy stock_opname_items_write on public.stock_opname_items for all to authenticated
  using (
    app.has_permission(tenant_id, 'inventory.manage')
    and exists (
      select 1 from public.stock_opnames o
      where o.id = opname_id and o.tenant_id = stock_opname_items.tenant_id
        and o.status = 'draft' and app.can_access_branch(o.tenant_id, o.branch_id)
    )
  )
  with check (
    app.has_permission(tenant_id, 'inventory.manage')
    and exists (
      select 1 from public.stock_opnames o
      where o.id = opname_id and o.tenant_id = stock_opname_items.tenant_id
        and o.status = 'draft' and app.can_access_branch(o.tenant_id, o.branch_id)
    )
  );

drop policy if exists stock_transfers_insert on public.stock_transfers;
create policy stock_transfers_insert on public.stock_transfers for insert to authenticated
  with check (
    app.has_permission(tenant_id, 'inventory.manage')
    and status = 'draft'
    and app.can_access_branch(tenant_id, from_branch_id)
    and app.can_access_branch(tenant_id, to_branch_id)
  );

drop policy if exists stock_transfers_update on public.stock_transfers;
create policy stock_transfers_update on public.stock_transfers for update to authenticated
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
create policy stock_transfer_items_write on public.stock_transfer_items for all to authenticated
  using (
    app.has_permission(tenant_id, 'inventory.manage')
    and exists (
      select 1 from public.stock_transfers s
      where s.id = transfer_id and s.tenant_id = stock_transfer_items.tenant_id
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
      where s.id = transfer_id and s.tenant_id = stock_transfer_items.tenant_id
        and s.status = 'draft'
        and app.can_access_branch(s.tenant_id, s.from_branch_id)
        and app.can_access_branch(s.tenant_id, s.to_branch_id)
    )
  );

drop policy if exists receivable_reminders_insert on public.receivable_reminders;
create policy receivable_reminders_insert on public.receivable_reminders for insert to authenticated
  with check (
    app.has_permission(tenant_id, 'receivables.manage')
    and sent_by = auth.uid()
    and exists (
      select 1 from public.receivables r
      where r.id = receivable_id and r.tenant_id = receivable_reminders.tenant_id
        and app.can_access_branch(r.tenant_id, r.branch_id)
    )
  );
