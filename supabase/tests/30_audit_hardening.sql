-- Regression coverage for the audit remediation migrations.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

-- Create a second branch with stock data, then restrict the cashier to branch A.
reset role;
set role service_role;

-- The test fixture needs one additional branch beyond the default trial cap.
update public.plans set max_branches = 2 where code = 'trial';

insert into public.branches (id, tenant_id, code, name)
select
  '50000000-0000-0000-0000-0000000000b2',
  t.id,
  'BR-B',
  'Cabang B'
from public.tenants t
where t.slug = 'toko-batik-a';

insert into public.warehouses (id, tenant_id, branch_id, code, name, is_default)
select
  '50000000-0000-0000-0000-0000000000b3',
  t.id,
  b.id,
  'WH-B',
  'Gudang Cabang B',
  true
from public.tenants t
join public.branches b on b.tenant_id = t.id and b.id = '50000000-0000-0000-0000-0000000000b2'
where t.slug = 'toko-batik-a';

insert into public.stock_balances (tenant_id, warehouse_id, variant_id, quantity)
select t.id, w.id, '20000000-0000-0000-0000-000000000001', 999
from public.tenants t
join public.warehouses w on w.tenant_id = t.id and w.id = '50000000-0000-0000-0000-0000000000b3'
where t.slug = 'toko-batik-a';

update public.tenant_users
set all_branches = false
where tenant_id = (select id from public.tenants where slug = 'toko-batik-a')
  and user_id = '00000000-0000-0000-0000-0000000000a2';

delete from public.tenant_user_branches
where tenant_id = (select id from public.tenants where slug = 'toko-batik-a')
  and tenant_user_id = (
    select id from public.tenant_users
    where tenant_id = (select id from public.tenants where slug = 'toko-batik-a')
      and user_id = '00000000-0000-0000-0000-0000000000a2'
  );

insert into public.tenant_user_branches (tenant_id, tenant_user_id, branch_id)
select tu.tenant_id, tu.id, b.id
from public.tenant_users tu
join public.branches b on b.tenant_id = tu.tenant_id and b.code = 'PST'
where tu.tenant_id = (select id from public.tenants where slug = 'toko-batik-a')
  and tu.user_id = '00000000-0000-0000-0000-0000000000a2';

-- Give the cashier read permissions needed to exercise branch scoping, but
-- deliberately do not grant sales.discount.
insert into public.role_permissions (tenant_id, role_id, permission_code)
select tu.tenant_id, tu.role_id, p.code
from public.tenant_users tu
cross join public.permissions p
where tu.tenant_id = (select id from public.tenants where slug = 'toko-batik-a')
  and tu.user_id = '00000000-0000-0000-0000-0000000000a2'
  and p.code in ('inventory.view', 'purchases.view')
on conflict do nothing;

reset role;

-- Owner sees stock in both branches; branch-restricted cashier sees only A.
select tst.login('00000000-0000-0000-0000-0000000000a1');
select tst.assert(
  (select count(*) = 1 from public.stock_balances where warehouse_id = '50000000-0000-0000-0000-0000000000b3'),
  'owner can read branch B stock'
);

select tst.login('00000000-0000-0000-0000-0000000000a2');
select tst.assert(
  (select count(*) = 0 from public.stock_balances where warehouse_id = '50000000-0000-0000-0000-0000000000b3'),
  'branch A cashier cannot read branch B stock'
);
select tst.assert(
  (select count(*) = 1 from public.stock_balances where warehouse_id = (select id from public.warehouses where code = 'GD-PST' and tenant_id = (select id from public.tenants where slug = 'toko-batik-a'))),
  'branch A cashier can read branch A stock'
);

-- Arbitrary-user authorization helpers are not executable by authenticated.
select tst.assert(
  not has_function_privilege('authenticated', 'app.user_has_permission(uuid,uuid,text)', 'execute'),
  'authenticated cannot query arbitrary-user permissions'
);
select tst.assert(
  not has_function_privilege('authenticated', 'app.user_can_access_branch(uuid,uuid,uuid)', 'execute'),
  'authenticated cannot query arbitrary-user branch access'
);
select tst.assert(
  has_function_privilege('service_role', 'app.user_has_permission(uuid,uuid,text)', 'execute')
  and has_function_privilege('service_role', 'app.user_can_access_branch(uuid,uuid,uuid)', 'execute'),
  'trusted server role retains internal authorization helper access'
);
select tst.assert(
  has_function_privilege('authenticated', 'app.has_permission(uuid,text)', 'execute')
  and has_function_privilege('authenticated', 'app.can_access_branch(uuid,uuid)', 'execute'),
  'authenticated retains auth.uid-scoped authorization wrappers'
);
select tst.assert(
  has_column_privilege('authenticated', 'public.notifications', 'read_at', 'update')
  and not has_column_privilege('authenticated', 'public.notifications', 'title', 'update'),
  'notification updates are restricted to read_at'
);

select tst.assert(
  not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename in ('stock_opnames', 'stock_opname_items', 'stock_transfers', 'stock_transfer_items')
      and cmd in ('INSERT', 'UPDATE', 'ALL')
  ),
  'stock opname and transfer writes require validated server RPCs'
);

-- Purchase return item must belong to the purchase referenced by the return.
reset role;
set role service_role;
insert into public.suppliers (id, tenant_id, name)
select '60000000-0000-0000-0000-0000000000a1', id, 'Supplier Audit'
from public.tenants where slug = 'toko-batik-a';

insert into public.purchases (id, tenant_id, supplier_id, branch_id, warehouse_id, po_number, grand_total)
select '60000000-0000-0000-0000-0000000000a2', t.id, s.id, b.id, w.id, 'PO-AUDIT-1', 100
from public.tenants t
join public.suppliers s on s.tenant_id = t.id and s.id = '60000000-0000-0000-0000-0000000000a1'
join public.branches b on b.tenant_id = t.id and b.code = 'PST'
join public.warehouses w on w.tenant_id = t.id and w.branch_id = b.id and w.is_default
where t.slug = 'toko-batik-a';

insert into public.purchases (id, tenant_id, supplier_id, branch_id, warehouse_id, po_number, grand_total)
select '60000000-0000-0000-0000-0000000000a3', t.id, s.id, b.id, w.id, 'PO-AUDIT-2', 100
from public.tenants t
join public.suppliers s on s.tenant_id = t.id and s.id = '60000000-0000-0000-0000-0000000000a1'
join public.branches b on b.tenant_id = t.id and b.code = 'PST'
join public.warehouses w on w.tenant_id = t.id and w.branch_id = b.id and w.is_default
where t.slug = 'toko-batik-a';

insert into public.purchase_items (id, tenant_id, purchase_id, variant_id, quantity, unit_cost, line_total)
select '60000000-0000-0000-0000-0000000000a4', t.id, '60000000-0000-0000-0000-0000000000a2',
       '20000000-0000-0000-0000-000000000001', 1, 100, 100
from public.tenants t where t.slug = 'toko-batik-a';

insert into public.purchase_items (id, tenant_id, purchase_id, variant_id, quantity, unit_cost, line_total)
select '60000000-0000-0000-0000-0000000000a5', t.id, '60000000-0000-0000-0000-0000000000a3',
       '20000000-0000-0000-0000-000000000001', 1, 100, 100
from public.tenants t where t.slug = 'toko-batik-a';

insert into public.purchase_returns (id, tenant_id, purchase_id, return_number, warehouse_id, total_amount, reason)
select '60000000-0000-0000-0000-0000000000a6', t.id, '60000000-0000-0000-0000-0000000000a2',
       'RET-AUDIT-1', w.id, 100, 'Regression test'
from public.tenants t
join public.branches b on b.tenant_id = t.id and b.code = 'PST'
join public.warehouses w on w.tenant_id = t.id and w.branch_id = b.id and w.is_default
where t.slug = 'toko-batik-a';

do $$
begin
  insert into public.purchase_return_items (tenant_id, purchase_return_id, purchase_item_id, variant_id, quantity, amount)
  select t.id, '60000000-0000-0000-0000-0000000000a6',
         '60000000-0000-0000-0000-0000000000a5',
         '20000000-0000-0000-0000-000000000001', 1, 100
  from public.tenants t where t.slug = 'toko-batik-a';
  raise exception 'expected purchase return integrity failure';
exception when sqlstate '23514' then null;
end $$;

-- Offline source cannot bypass the cashier discount ceiling.
set role service_role;
do $$
begin
  perform public.commit_sale(jsonb_build_object(
    'tenant_id', (select id from public.tenants where slug = 'toko-batik-a'),
    'user_id', '00000000-0000-0000-0000-0000000000a2',
    'branch_id', (select id from public.branches where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and code = 'PST'),
    'client_tx_id', '70000000-0000-0000-0000-0000000000a1',
    'source', 'offline',
    'items', jsonb_build_array(jsonb_build_object(
      'variant_id', '20000000-0000-0000-0000-000000000001',
      'quantity', 1,
      'unit_price', 250000,
      'line_subtotal', 250000,
      'discount_amount', 50000,
      'discount_kind', 'amount',
      'discount_value', 50000,
      'line_total', 200000
    )),
    'subtotal', 250000,
    'item_discount_total', 50000,
    'transaction_discount', 0,
    'taxable_amount', 200000,
    'tax_rate_bp', 0,
    'tax_inclusive', false,
    'tax_amount', 0,
    'shipping_fee', 0,
    'grand_total', 200000,
    'due_amount', 0,
    'change_amount', 0,
    'payments', jsonb_build_array(jsonb_build_object(
      'payment_method_id', (select id from public.payment_methods where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and type = 'cash'),
      'type', 'cash',
      'amount', 200000,
      'tendered', 200000
    ))
  ));
  raise exception 'expected cashier discount rejection';
exception when insufficient_privilege then null;
end $$;

-- Shared Postgres rate-limit counter increments atomically.
reset role;
set role service_role;
select tst.assert(
  (select hit_count = 1 from public.consume_rate_limit('audit-rate-limit-test', 10000)),
  'first shared rate limit hit is one'
);
select tst.assert(
  (select hit_count = 2 from public.consume_rate_limit('audit-rate-limit-test', 10000)),
  'shared rate limit counter increments'
);

-- Product and initial stock are one transaction: invalid initial stock
-- must roll back the product and its variants as well.
select tst.login('00000000-0000-0000-0000-0000000000a1');
do $$
begin
  perform public.save_product_with_initial_stock(
    jsonb_build_object(
      'tenant_id', (select id from public.tenants where slug = 'toko-batik-a'),
      'id', null,
      'name', 'Atomic Initial Stock Failure',
      'track_stock', true,
      'status', 'active',
      'variants', jsonb_build_array(jsonb_build_object(
        'id', null,
        'sku', 'ATOMIC-FAIL-001',
        'name', '',
        'cost_price', 100,
        'sell_price', 200,
        'wholesale_price', null,
        'wholesale_min_qty', null,
        'member_price', null,
        'min_stock', 0,
        'barcode', null,
        'barcode_format', 'CODE128',
        'status', 'active'
      ))
    ),
    (select id from public.branches where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and code = 'PST'),
    jsonb_build_array(jsonb_build_object('sku', 'SKU-DOES-NOT-EXIST', 'quantity', 1))
  );
  raise exception 'expected invalid initial stock failure';
exception when sqlstate '22023' then null;
end $$;
select tst.assert(
  (select count(*) = 0 from public.products where name = 'Atomic Initial Stock Failure'),
  'failed initial stock rolls back product creation'
);

-- Database independently recomputes tax instead of trusting the caller.
reset role;
set role service_role;
update public.store_settings
set tax_enabled = true, tax_rate_bp = 1000, tax_inclusive = false
where tenant_id = (select id from public.tenants where slug = 'toko-batik-a');

do $$
begin
  perform public.commit_sale(jsonb_build_object(
    'tenant_id', (select id from public.tenants where slug = 'toko-batik-a'),
    'user_id', '00000000-0000-0000-0000-0000000000a1',
    'branch_id', (select id from public.branches where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and code = 'PST'),
    'client_tx_id', '70000000-0000-0000-0000-0000000000a2',
    'source', 'online',
    'items', jsonb_build_array(jsonb_build_object(
      'variant_id', '20000000-0000-0000-0000-000000000001',
      'quantity', 1,
      'unit_price', 250000,
      'line_subtotal', 250000,
      'discount_amount', 0,
      'line_total', 250000
    )),
    'subtotal', 250000,
    'item_discount_total', 0,
    'transaction_discount', 0,
    'taxable_amount', 250000,
    'tax_rate_bp', 1000,
    'tax_inclusive', false,
    'tax_amount', 0,
    'shipping_fee', 0,
    'grand_total', 250000,
    'due_amount', 0,
    'change_amount', 0,
    'payments', jsonb_build_array(jsonb_build_object(
      'payment_method_id', (select id from public.payment_methods where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and type = 'cash'),
      'type', 'cash',
      'amount', 250000,
      'tendered', 250000
    ))
  ));
  raise exception 'expected tax calculation rejection';
exception when check_violation then null;
end $$;

-- Stock opname snapshots physical counts and applies deltas exactly once.
reset role;
set role service_role;
do $$
declare
  v_tenant uuid := (select id from public.tenants where slug = 'toko-batik-a');
  v_branch uuid := (select id from public.branches where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and code = 'PST');
  v_warehouse uuid := (select id from public.warehouses where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and code = 'GD-PST');
  v_opname uuid;
  v_variant uuid;
  v_system numeric(14,3);
  v_before numeric(14,3);
  v_after numeric(14,3);
  v_movements integer;
begin
  v_opname := public.create_stock_opname(v_tenant, '00000000-0000-0000-0000-0000000000a1', v_branch, v_warehouse, 'OPN-AUDIT-001', 'Test opname');
  select variant_id, system_qty into v_variant, v_system
  from public.stock_opname_items where tenant_id = v_tenant and opname_id = v_opname limit 1;
  if v_variant is null then raise exception 'expected at least one stock opname item'; end if;

  select coalesce(quantity, 0) into v_before from public.stock_balances
  where tenant_id = v_tenant and warehouse_id = v_warehouse and variant_id = v_variant;

  perform public.update_stock_opname_counts(v_tenant, '00000000-0000-0000-0000-0000000000a1', v_opname,
    jsonb_build_array(jsonb_build_object('variantId', v_variant, 'countedQty', v_system + 1)));

  -- Simulate a stock receipt after the snapshot/count was recorded. Confirm
  -- must rebase against this live balance so final quantity equals physical count.
  insert into public.stock_movements (
    tenant_id, branch_id, warehouse_id, variant_id, movement_type,
    quantity, reference_type, reference_id, note, created_by
  ) values (
    v_tenant, v_branch, v_warehouse, v_variant, 'adjustment_in',
    2, 'audit', gen_random_uuid(), 'Concurrent stock receipt', '00000000-0000-0000-0000-0000000000a1'
  );

  v_movements := public.confirm_stock_opname(v_tenant, '00000000-0000-0000-0000-0000000000a1', v_opname);

  select quantity into v_after from public.stock_balances
  where tenant_id = v_tenant and warehouse_id = v_warehouse and variant_id = v_variant;

  if v_after is distinct from v_before + 1 then
    raise exception 'stock opname delta was not applied atomically: before %, after %', v_before, v_after;
  end if;
  if (select status <> 'completed' from public.stock_opnames where id = v_opname) then
    raise exception 'stock opname was not completed';
  end if;
  if not exists (select 1 from public.stock_movements where reference_type = 'opname' and reference_id = v_opname and quantity = -1) then
    raise exception 'stock opname movement not written';
  end if;
  begin
    perform public.confirm_stock_opname(v_tenant, '00000000-0000-0000-0000-0000000000a1', v_opname);
    raise exception 'expected second confirmation to fail';
  exception when sqlstate '55000' then null;
  end;
end $$;

-- Stock transfers deduct at send, receive partial quantities, and are retry-safe.
reset role;
set role service_role;
do $$
declare
  v_tenant uuid := (select id from public.tenants where slug = 'toko-batik-a');
  v_branch_a uuid := (select id from public.branches where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and code = 'PST');
  v_branch_b uuid := (select id from public.branches where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and code = 'BR-B');
  v_wh_a uuid := (select id from public.warehouses where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and code = 'GD-PST');
  v_wh_b uuid := '50000000-0000-0000-0000-0000000000b3';
  v_variant uuid := '20000000-0000-0000-0000-000000000001';
  v_before_a numeric(14,3);
  v_before_b numeric(14,3);
  v_after_a numeric(14,3);
  v_after_b numeric(14,3);
  v_transfer uuid;
  v_result jsonb;
begin
  insert into public.stock_movements (
    tenant_id, branch_id, warehouse_id, variant_id, movement_type,
    quantity, reference_type, reference_id, note, created_by
  ) values (
    v_tenant, v_branch_a, v_wh_a, v_variant, 'initial',
    10, 'audit', gen_random_uuid(), 'Seed transfer stock', '00000000-0000-0000-0000-0000000000a1'
  );
  select quantity into v_before_a from public.stock_balances
  where tenant_id = v_tenant and warehouse_id = v_wh_a and variant_id = v_variant;
  select quantity into v_before_b from public.stock_balances
  where tenant_id = v_tenant and warehouse_id = v_wh_b and variant_id = v_variant;

  v_transfer := public.create_stock_transfer(
    v_tenant, '00000000-0000-0000-0000-0000000000a1',
    v_branch_a, v_wh_a, v_branch_b, v_wh_b, 'TRF-AUDIT-001',
    jsonb_build_array(jsonb_build_object('variantId', v_variant, 'quantity', 2)),
    'Test transfer'
  );
  perform public.send_stock_transfer(v_tenant, '00000000-0000-0000-0000-0000000000a1', v_transfer);

  select quantity into v_after_a from public.stock_balances
  where tenant_id = v_tenant and warehouse_id = v_wh_a and variant_id = v_variant;
  if v_after_a is distinct from v_before_a - 2 then
    raise exception 'transfer send did not deduct source stock';
  end if;

  v_result := public.receive_stock_transfer(v_tenant, '00000000-0000-0000-0000-0000000000a1', v_transfer,
    jsonb_build_array(jsonb_build_object('variantId', v_variant, 'receivedQuantity', 1)));
  if (v_result ->> 'completed')::boolean then raise exception 'partial receipt marked complete'; end if;

  -- Retrying the same cumulative receipt must not create another movement.
  perform public.receive_stock_transfer(v_tenant, '00000000-0000-0000-0000-0000000000a1', v_transfer,
    jsonb_build_array(jsonb_build_object('variantId', v_variant, 'receivedQuantity', 1)));

  select quantity into v_after_b from public.stock_balances
  where tenant_id = v_tenant and warehouse_id = v_wh_b and variant_id = v_variant;
  if v_after_b is distinct from v_before_b + 1 then
    raise exception 'retry duplicated a partial transfer receipt';
  end if;

  v_result := public.receive_stock_transfer(v_tenant, '00000000-0000-0000-0000-0000000000a1', v_transfer,
    jsonb_build_array(jsonb_build_object('variantId', v_variant, 'receivedQuantity', 2)));
  if not (v_result ->> 'completed')::boolean then raise exception 'full receipt did not complete transfer'; end if;

  -- Retry after the transfer is fully received must also return success.
  v_result := public.receive_stock_transfer(v_tenant, '00000000-0000-0000-0000-0000000000a1', v_transfer,
    jsonb_build_array(jsonb_build_object('variantId', v_variant, 'receivedQuantity', 2)));
  if not (v_result ->> 'completed')::boolean or (v_result ->> 'received_items')::integer <> 0 then
    raise exception 'completed transfer retry was not idempotent';
  end if;

  select quantity into v_after_b from public.stock_balances
  where tenant_id = v_tenant and warehouse_id = v_wh_b and variant_id = v_variant;
  if v_after_b is distinct from v_before_b + 2 then
    raise exception 'transfer receipt total is incorrect';
  end if;
  if (select status <> 'received' from public.stock_transfers where id = v_transfer) then
    raise exception 'transfer status did not become received';
  end if;
  if (select count(*) <> 2 from public.stock_movements where reference_type = 'transfer' and reference_id = v_transfer and movement_type = 'transfer_in') then
    raise exception 'transfer receipt retry created duplicate movements';
  end if;
end $$;

reset role;
\echo '  audit hardening OK'
