-- Integration tests: onboarding, tenant isolation, RLS, sale commit,
-- idempotency, stock ledger, void, privilege escalation.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create schema if not exists tst;
-- helpers --------------------------------------------------------------
create or replace function tst.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false);
  if p_uid is null then execute 'reset role'; else execute 'set role authenticated'; end if;
end $$;

create or replace function tst.assert(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'ASSERTION FAILED: %', p_msg; end if;
end $$;

-- users ------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner.a@test.id', now(), '{"full_name":"Owner A"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner.b@test.id', now(), '{"full_name":"Owner B"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'kasir.a@test.id', now(), '{"full_name":"Kasir A"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'unverified@test.id', null, '{}');

grant usage on schema tst to authenticated, service_role;
grant execute on all functions in schema tst to authenticated, service_role;

-- onboarding ---------------------------------------------------------------
select tst.login('00000000-0000-0000-0000-0000000000a1');
select public.create_tenant('Toko Batik A', 'toko-batik-a', 'batik', 'Pusat Solo', '081234567890', 'Jl. Slamet Riyadi') as tenant_a \gset
select tst.login('00000000-0000-0000-0000-0000000000b1');
select public.create_tenant('Minimarket B', 'minimarket-b', 'minimarket', 'Pusat', null, null) as tenant_b \gset

select set_config('t.a', :'tenant_a', false);

-- unverified email cannot create tenant
select tst.login('00000000-0000-0000-0000-0000000000c1');
do $$ begin
  perform public.create_tenant('X', 'xx-shop', 'retail', 'Pusat');
  raise exception 'expected failure';
exception when others then
  if sqlerrm = 'expected failure' then raise; end if;
end $$;

-- duplicate slug rejected
select tst.login('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  perform public.create_tenant('Dup', 'minimarket-b', 'retail', 'Pusat');
  raise exception 'expected failure';
exception when sqlstate '23505' then null;
end $$;

select tst.login(null);
select id as branch_a from public.branches where tenant_id = :'tenant_a' \gset
select id as wh_a from public.warehouses where tenant_id = :'tenant_a' \gset
select id as pm_cash_a from public.payment_methods where tenant_id = :'tenant_a' and type = 'cash' \gset
select id as pm_qris_a from public.payment_methods where tenant_id = :'tenant_a' and type = 'qris' \gset
select id as cashier_role_a from public.roles where tenant_id = :'tenant_a' and code = 'cashier' \gset
select id as owner_role_a from public.roles where tenant_id = :'tenant_a' and code = 'owner' \gset
select tst.assert((select count(*) = 5 from public.roles where tenant_id = :'tenant_a'), '5 default roles');
select tst.assert((select status = 'trialing' from public.subscriptions where tenant_id = :'tenant_a'), 'trial subscription');

-- catalog: owner A creates a product through RLS ----------------------------
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into public.products (id, tenant_id, name) values ('10000000-0000-0000-0000-000000000001', :'tenant_a', 'Batik Tulis Parang');
insert into public.product_variants (id, tenant_id, product_id, sku, name, cost_price, sell_price, member_price, wholesale_price, wholesale_min_qty, is_default, min_stock)
values ('20000000-0000-0000-0000-000000000001', :'tenant_a', '10000000-0000-0000-0000-000000000001', 'BTK-001', '', 150000, 250000, 230000, 200000, 10, true, 2);
insert into public.product_barcodes (tenant_id, variant_id, barcode, format) values (:'tenant_a', '20000000-0000-0000-0000-000000000001', '8991234567895', 'EAN13');

-- owner B cannot see / reference tenant A data ---------------------------------
select tst.login('00000000-0000-0000-0000-0000000000b1');
select tst.assert((select count(*) = 0 from public.products), 'B sees no A products');
select tst.assert((select count(*) = 0 from public.v_pos_catalog where tenant_id = :'tenant_a'), 'B sees no A catalog');
do $$ begin
  insert into public.products (tenant_id, name) values (current_setting('t.a')::uuid, 'Hack');
  raise exception 'expected failure';
exception when others then
  if sqlerrm = 'expected failure' then raise; end if;
end $$;
-- composite FK blocks cross-tenant variant reference even for trusted writer
select tst.login(null);
do $$ begin
  insert into public.product_variants (tenant_id, product_id, sku, sell_price)
  select t.id, '10000000-0000-0000-0000-000000000001', 'X-1', 1 from public.tenants t where t.slug = 'minimarket-b';
  raise exception 'expected failure';
exception when foreign_key_violation then null;
end $$;

-- clients cannot write ledgers ------------------------------------------------
select tst.login('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  insert into public.stock_balances (tenant_id, warehouse_id, variant_id, quantity)
  select tenant_id, id, '20000000-0000-0000-0000-000000000001', 999 from public.warehouses limit 1;
  raise exception 'expected failure';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform public.commit_sale('{}'::jsonb);
  raise exception 'expected failure';
exception when insufficient_privilege then null;
end $$;
-- owner cannot escalate themselves to super admin
do $$ begin
  update public.profiles set is_super_admin = true where id = auth.uid();
  raise exception 'expected failure';
exception when others then
  if sqlerrm = 'expected failure' then raise; end if;
end $$;
-- customers' aggregate columns are protected
insert into public.customers (id, tenant_id, name, whatsapp, is_member, total_spent, points_balance)
values ('30000000-0000-0000-0000-000000000001', :'tenant_a', 'Bu Sari', '08111111111', true, 999999, 999);
select tst.assert((select total_spent = 0 and points_balance = 0 from public.customers where id = '30000000-0000-0000-0000-000000000001'), 'aggregates reset on insert');

-- initial stock via server RPC ------------------------------------------------
select tst.login(null);
set role service_role;
select public.adjust_stock(:'tenant_a', '00000000-0000-0000-0000-0000000000a1', :'wh_a', '20000000-0000-0000-0000-000000000001', 'initial', 5, 'Stok awal') as bal \gset
select tst.assert(:bal = 5, 'balance after initial = 5');

-- commit sale: 2 x 250.000, 10% trx discount, cash 500.000 -> change ----------
\set tx1 '40000000-0000-0000-0000-000000000001'
select public.commit_sale(jsonb_build_object(
  'tenant_id', :'tenant_a', 'user_id', '00000000-0000-0000-0000-0000000000a1', 'branch_id', :'branch_a',
  'client_tx_id', :'tx1', 'customer_id', '30000000-0000-0000-0000-000000000001',
  'items', jsonb_build_array(jsonb_build_object('variant_id', '20000000-0000-0000-0000-000000000001', 'quantity', 2,
      'unit_price', 230000, 'price_tier', 'member', 'line_subtotal', 460000, 'discount_amount', 0, 'line_total', 460000)),
  'subtotal', 460000, 'item_discount_total', 0, 'transaction_discount', 46000,
  'transaction_discount_input', jsonb_build_object('kind', 'percent', 'value', 1000),
  'taxable_amount', 414000, 'tax_rate_bp', 0, 'tax_inclusive', false, 'tax_amount', 0,
  'shipping_fee', 0, 'grand_total', 414000, 'due_amount', 0, 'change_amount', 86000,
  'payments', jsonb_build_array(jsonb_build_object('payment_method_id', :'pm_cash_a', 'type', 'cash', 'amount', 414000, 'tendered', 500000))
)) as r1 \gset
select tst.assert((:'r1'::jsonb ->> 'duplicate')::boolean = false, 'first commit not duplicate');
select tst.assert((select quantity = 3 from public.stock_balances where variant_id = '20000000-0000-0000-0000-000000000001'), 'stock decremented to 3');
select tst.assert((select change_amount = 86000 and paid_amount = 414000 and total_cost = 300000 from public.sales where client_tx_id = :'tx1'), 'sale amounts');
select tst.assert((select total_spent = 414000 from public.customers where id = '30000000-0000-0000-0000-000000000001'), 'customer total spent');
select tst.assert((select invoice_number like 'INV-PST-%-0001' from public.sales where client_tx_id = :'tx1'), 'invoice number format');

-- same client_tx_id again => idempotent, no double stock movement
select public.commit_sale(jsonb_build_object(
  'tenant_id', :'tenant_a', 'user_id', '00000000-0000-0000-0000-0000000000a1', 'branch_id', :'branch_a',
  'client_tx_id', :'tx1', 'items', '[]'::jsonb)) as r1b \gset
select tst.assert((:'r1b'::jsonb ->> 'duplicate')::boolean = true, 'retry flagged duplicate');
select tst.assert((select count(*) = 1 from public.sales where client_tx_id = :'tx1'), 'one sale only');
select tst.assert((select count(*) = 2 from public.stock_movements where variant_id = '20000000-0000-0000-0000-000000000001'), 'two movements (initial + sale)');

-- tampered price rejected online
do $$ begin
  perform public.commit_sale(jsonb_build_object(
    'tenant_id', (select id from public.tenants where slug = 'toko-batik-a'), 'user_id', '00000000-0000-0000-0000-0000000000a1',
    'branch_id', (select id from public.branches b where b.tenant_id = (select id from public.tenants where slug = 'toko-batik-a')),
    'client_tx_id', gen_random_uuid(),
    'items', jsonb_build_array(jsonb_build_object('variant_id', '20000000-0000-0000-0000-000000000001', 'quantity', 1,
        'unit_price', 1000, 'line_subtotal', 1000, 'discount_amount', 0, 'line_total', 1000)),
    'subtotal', 1000, 'item_discount_total', 0, 'taxable_amount', 1000, 'grand_total', 1000,
    'payments', jsonb_build_array(jsonb_build_object('payment_method_id',
        (select id from public.payment_methods where type = 'cash' and tenant_id = (select id from public.tenants where slug = 'toko-batik-a')),
        'type', 'cash', 'amount', 1000, 'tendered', 1000))));
  raise exception 'expected failure';
exception when sqlstate 'P0005' then null;
end $$;

-- insufficient stock online rejected (only 3 left)
do $$ begin
  perform public.commit_sale(jsonb_build_object(
    'tenant_id', (select id from public.tenants where slug = 'toko-batik-a'), 'user_id', '00000000-0000-0000-0000-0000000000a1',
    'branch_id', (select id from public.branches b where b.tenant_id = (select id from public.tenants where slug = 'toko-batik-a')),
    'client_tx_id', gen_random_uuid(),
    'items', jsonb_build_array(jsonb_build_object('variant_id', '20000000-0000-0000-0000-000000000001', 'quantity', 4,
        'unit_price', 250000, 'line_subtotal', 1000000, 'discount_amount', 0, 'line_total', 1000000)),
    'subtotal', 1000000, 'item_discount_total', 0, 'taxable_amount', 1000000, 'grand_total', 1000000,
    'payments', jsonb_build_array(jsonb_build_object('payment_method_id',
        (select id from public.payment_methods where type = 'qris' and tenant_id = (select id from public.tenants where slug = 'toko-batik-a')),
        'type', 'qris', 'amount', 1000000, 'tendered', 1000000))));
  raise exception 'expected failure';
exception when sqlstate 'P0002' then null;
end $$;

-- offline sale beyond stock is accepted but flagged for review (conflict rule)
\set tx2 '40000000-0000-0000-0000-000000000002'
select public.commit_sale(jsonb_build_object(
  'tenant_id', :'tenant_a', 'user_id', '00000000-0000-0000-0000-0000000000a1', 'branch_id', :'branch_a',
  'client_tx_id', :'tx2', 'source', 'offline', 'device_id', 'device-test-01',
  'items', jsonb_build_array(jsonb_build_object('variant_id', '20000000-0000-0000-0000-000000000001', 'quantity', 4,
      'unit_price', 250000, 'line_subtotal', 1000000, 'discount_amount', 0, 'line_total', 1000000)),
  'subtotal', 1000000, 'item_discount_total', 0, 'taxable_amount', 1000000, 'grand_total', 1000000,
  'payments', jsonb_build_array(jsonb_build_object('payment_method_id', :'pm_qris_a', 'type', 'qris', 'amount', 1000000, 'tendered', 1000000))
)) as r2 \gset
select tst.assert((:'r2'::jsonb ->> 'needs_review')::boolean, 'offline oversell flagged');
select tst.assert((select quantity = -1 from public.stock_balances where variant_id = '20000000-0000-0000-0000-000000000001'), 'stock -1 after offline oversell');
select tst.assert((select count(*) = 1 from public.notifications where type = 'stock_negative'), 'negative stock notification');
select tst.assert((select status = 'conflict' from public.sync_events where client_event_id = :'tx2'), 'sync conflict recorded');

-- credit sale without customer rejected
do $$ begin
  perform public.commit_sale(jsonb_build_object(
    'tenant_id', (select id from public.tenants where slug = 'toko-batik-a'), 'user_id', '00000000-0000-0000-0000-0000000000a1',
    'branch_id', (select id from public.branches b where b.tenant_id = (select id from public.tenants where slug = 'toko-batik-a')),
    'client_tx_id', gen_random_uuid(), 'source', 'offline',
    'items', jsonb_build_array(jsonb_build_object('variant_id', '20000000-0000-0000-0000-000000000001', 'quantity', 1,
        'unit_price', 250000, 'line_subtotal', 250000, 'discount_amount', 0, 'line_total', 250000)),
    'subtotal', 250000, 'item_discount_total', 0, 'taxable_amount', 250000, 'grand_total', 250000,
    'due_amount', 250000, 'payments', '[]'::jsonb));
  raise exception 'expected failure';
exception when sqlstate '22023' then null;
end $$;

-- void sale 1 => stock restored by exactly 2
select public.void_sale(:'tenant_a', '00000000-0000-0000-0000-0000000000a1', (select id from public.sales where client_tx_id = :'tx1'), 'Salah input') as v1 \gset
select tst.assert((select quantity = 1 from public.stock_balances where variant_id = '20000000-0000-0000-0000-000000000001'), 'stock restored after void');
select tst.assert((select status = 'voided' from public.sales where client_tx_id = :'tx1'), 'sale voided');
select tst.assert((select total_spent = 0 from public.customers where id = '30000000-0000-0000-0000-000000000001'), 'total spent reverted');
do $$ begin
  perform public.void_sale((select id from public.tenants where slug = 'toko-batik-a'), '00000000-0000-0000-0000-0000000000a1',
    (select id from public.sales where client_tx_id = '40000000-0000-0000-0000-000000000001'), 'Lagi');
  raise exception 'expected failure';
exception when sqlstate '22023' then null;
end $$;

-- ledger is immutable even for the server
do $$ begin
  update public.stock_movements set quantity = 100;
  raise exception 'expected failure';
exception when sqlstate 'P0001' then null;
end $$;
do $$ begin
  update public.sales set grand_total = 1;
  raise exception 'expected failure';
exception when others then
  if sqlerrm = 'expected failure' then raise; end if;
end $$;

-- membership: invite cashier, cashier permissions ----------------------------------
reset role;
insert into public.tenant_invitations (tenant_id, email, role_id, all_branches, token_hash, invited_by)
values (:'tenant_a', 'kasir.a@test.id', :'cashier_role_a', true, encode(digest('secret-token', 'sha256'), 'hex'), '00000000-0000-0000-0000-0000000000a1');
select tst.login('00000000-0000-0000-0000-0000000000a2');
select public.accept_invitation('secret-token') as joined \gset
select tst.assert(:'joined' = :'tenant_a', 'cashier joined tenant A');
select tst.assert((select count(*) = 1 from public.products), 'cashier sees products');
select tst.assert((select count(*) = 2 from public.sales), 'cashier sees branch sales');
select tst.assert(app.has_permission(current_setting('t.a')::uuid, 'sales.create'), 'auth.uid permission wrapper remains available');
do $authz$ begin
  perform app.user_has_permission('00000000-0000-0000-0000-0000000000a1', current_setting('t.a')::uuid, 'sales.discount');
  raise exception 'expected helper denial';
exception when insufficient_privilege then null;
end $authz$;
do $authz$ begin
  perform app.user_can_access_branch('00000000-0000-0000-0000-0000000000a1', current_setting('t.a')::uuid,
    (select id from public.branches where tenant_id = current_setting('t.a')::uuid));
  raise exception 'expected helper denial';
exception when insufficient_privilege then null;
end $authz$;
-- cashier cannot manage products
do $$ begin
  update public.products set name = 'Hacked' where id = '10000000-0000-0000-0000-000000000001';
  if found then raise exception 'expected no rows'; end if;
end $$;
select tst.assert((select name = 'Batik Tulis Parang' from public.products where id = '10000000-0000-0000-0000-000000000001'), 'product unchanged');
-- cashier cannot escalate to owner
do $$ begin
  update public.tenant_users set role_id = (select id from public.roles where code = 'owner' limit 1) where user_id = auth.uid();
  if found then raise exception 'escalation succeeded'; end if;
end $$;
-- invitation cannot be reused
do $$ begin
  perform public.accept_invitation('secret-token');
  raise exception 'expected failure';
exception when others then
  if sqlerrm = 'expected failure' then raise; end if;
end $$;

-- dashboard is RLS-aware: owner sees revenue, B sees error ----------------------
select tst.login('00000000-0000-0000-0000-0000000000a1');
select public.dashboard_summary(:'tenant_a', current_date - 1, current_date + 1) as dash \gset
select tst.assert((:'dash'::jsonb ->> 'transactions')::int = 1, 'dashboard counts non-voided sales');
select tst.assert((:'dash'::jsonb ->> 'revenue')::bigint = 1000000, 'dashboard revenue');
select tst.login('00000000-0000-0000-0000-0000000000b1');
do $$ begin
  perform public.dashboard_summary(current_setting('t.a')::uuid, current_date, current_date);
  raise exception 'expected failure';
exception when insufficient_privilege then null;
end $$;

select tst.login(null);
\echo '  core flows OK'

-- save_product: atomic create/update with variants + barcode uniqueness ---------
select tst.login('00000000-0000-0000-0000-0000000000a1');
select public.save_product(jsonb_build_object(
  'tenant_id', :'tenant_a', 'name', 'Kaos Polos',
  'variants', jsonb_build_array(
    jsonb_build_object('sku', 'KAOS-S', 'name', 'S', 'cost_price', 30000, 'sell_price', 50000, 'barcode', '2000000000015', 'barcode_format', 'EAN13'),
    jsonb_build_object('sku', 'KAOS-M', 'name', 'M', 'cost_price', 30000, 'sell_price', 50000)
  ))) as kaos \gset
select tst.assert((select count(*) = 2 from public.product_variants where product_id = :'kaos' and deleted_at is null), 'two variants');
select tst.assert((select has_variants from public.products where id = :'kaos'), 'has_variants');
-- update: drop M, rename S
select public.save_product(jsonb_build_object(
  'tenant_id', :'tenant_a', 'id', :'kaos', 'name', 'Kaos Polos Premium',
  'variants', jsonb_build_array(jsonb_build_object('id', (select id from public.product_variants where sku = 'KAOS-S'),
    'sku', 'KAOS-S', 'name', 'S', 'cost_price', 30000, 'sell_price', 55000, 'barcode', '2000000000015', 'barcode_format', 'EAN13'))));
select tst.assert((select count(*) = 1 from public.product_variants where product_id = :'kaos' and deleted_at is null), 'variant soft-deleted');
select tst.assert((select sell_price = 55000 and is_default from public.product_variants where sku = 'KAOS-S'), 'variant updated + default');
-- duplicate barcode within tenant rejected (whole save rolled back)
do $$ begin
  perform public.save_product(jsonb_build_object('tenant_id', current_setting('t.a')::uuid, 'name', 'Dup',
    'variants', jsonb_build_array(jsonb_build_object('sku', 'DUP-1', 'cost_price', 1, 'sell_price', 2, 'barcode', '2000000000015'))));
  raise exception 'expected failure';
exception when unique_violation then null;
end $$;
select tst.assert((select count(*) = 0 from public.products where name = 'Dup'), 'rolled back');
-- cashier cannot save products
select tst.login('00000000-0000-0000-0000-0000000000a2');
do $$ begin
  perform public.save_product(jsonb_build_object('tenant_id', current_setting('t.a')::uuid, 'name', 'X',
    'variants', jsonb_build_array(jsonb_build_object('sku', 'X-1', 'cost_price', 1, 'sell_price', 2))));
  raise exception 'expected failure';
exception when insufficient_privilege then null;
end $$;
select tst.login('00000000-0000-0000-0000-0000000000a1');
select public.delete_product(:'tenant_a', :'kaos');
select tst.assert((select deleted_at is not null from public.products where id = :'kaos'), 'soft deleted');
select tst.assert((select count(*) = 0 from public.v_pos_catalog where product_id = :'kaos'), 'hidden from POS');
select tst.login(null);
\echo '  product flows OK'


-- P0 regression: offline cashier discount above policy must be flagged.
select tst.login(null);
set role service_role;
select public.adjust_stock(:'tenant_a', '00000000-0000-0000-0000-0000000000a1', :'wh_a',
  '20000000-0000-0000-0000-000000000001', 'adjustment_in', 2, 'P0 discount test stock');
select public.commit_sale(jsonb_build_object(
  'tenant_id', :'tenant_a',
  'user_id', '00000000-0000-0000-0000-0000000000a2',
  'branch_id', :'branch_a',
  'client_tx_id', gen_random_uuid(),
  'source', 'offline',
  'device_id', 'device-discount-test',
  'items', jsonb_build_array(jsonb_build_object(
    'variant_id', '20000000-0000-0000-0000-000000000001',
    'quantity', 1,
    'unit_price', 250000,
    'line_subtotal', 250000,
    'discount_amount', 50000,
    'discount_kind', 'percent',
    'discount_value', 2000,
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
    'payment_method_id', :'pm_qris_a',
    'type', 'qris',
    'amount', 200000,
    'tendered', 200000
  ))
)) as offline_discount_result \gset
select tst.assert(
  (select needs_review and review_reason like '%Diskon offline melebihi batas kasir%'
   from public.sales where id = (:'offline_discount_result'::jsonb ->> 'sale_id')::uuid),
  'offline cashier discount over limit is persisted as needs_review'
);
select tst.assert(
  (select status = 'conflict' and error like '%Diskon offline melebihi batas kasir%'
   from public.sync_events
   where client_event_id = (select client_tx_id from public.sales where id = (:'offline_discount_result'::jsonb ->> 'sale_id')::uuid)),
  'offline discount review is reflected in sync event conflict status'
);

-- The same over-limit discount must be rejected for an online cashier sale.
do $$ begin
  perform public.commit_sale(jsonb_build_object(
    'tenant_id', current_setting('t.a')::uuid,
    'user_id', '00000000-0000-0000-0000-0000000000a2',
    'branch_id', (select id from public.branches b where b.tenant_id = current_setting('t.a')::uuid),
    'client_tx_id', gen_random_uuid(),
    'source', 'online',
    'items', jsonb_build_array(jsonb_build_object(
      'variant_id', '20000000-0000-0000-0000-000000000001',
      'quantity', 1,
      'unit_price', 250000,
      'line_subtotal', 250000,
      'discount_amount', 50000,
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
      'payment_method_id', (select id from public.payment_methods where tenant_id = current_setting('t.a')::uuid and type = 'qris'),
      'type', 'qris',
      'amount', 200000,
      'tendered', 200000
    ))
  ));
  raise exception 'expected cashier discount rejection';
exception when insufficient_privilege then null;
end $$;
reset role;
\echo '  P0 discount policy OK'


-- P1 regression: SQL independently recomputes the configured tax amount.
select tst.login(null);
set role service_role;
update public.store_settings
set tax_enabled = true, tax_rate_bp = 1000, tax_inclusive = false
where tenant_id = :'tenant_a';
do $tax$ begin
  perform public.commit_sale(jsonb_build_object(
    'tenant_id', current_setting('t.a')::uuid,
    'user_id', '00000000-0000-0000-0000-0000000000a1',
    'branch_id', (select id from public.branches where tenant_id = current_setting('t.a')::uuid),
    'client_tx_id', gen_random_uuid(),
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
    'tax_amount', 1,
    'shipping_fee', 0,
    'grand_total', 250001,
    'due_amount', 0,
    'change_amount', 0,
    'payments', jsonb_build_array(jsonb_build_object(
      'payment_method_id', (select id from public.payment_methods where tenant_id = current_setting('t.a')::uuid and type = 'qris'),
      'type', 'qris',
      'amount', 250001,
      'tendered', 250001
    ))
  ));
  raise exception 'expected tax validation failure';
exception when sqlstate '22023' then null;
end $tax$;
update public.store_settings
set tax_enabled = false, tax_rate_bp = 0, tax_inclusive = false
where tenant_id = :'tenant_a';
reset role;
\echo '  tax database validation OK'


-- P1 regression: product and initial stock are committed atomically.
select tst.login('00000000-0000-0000-0000-0000000000a1');
select public.save_product_with_initial_stock(jsonb_build_object(
  'tenant_id', :'tenant_a',
  'branch_id', :'branch_a',
  'name', 'Produk Stok Atomik',
  'track_stock', true,
  'variants', jsonb_build_array(jsonb_build_object(
    'sku', 'ATOMIK-1',
    'name', 'Satu',
    'cost_price', 10000,
    'sell_price', 20000,
    'initial_stock', 7
  ))
)) as atomic_product_id \gset
select tst.assert(
  (select sb.quantity = 7
   from public.stock_balances sb
   join public.product_variants pv on pv.id = sb.variant_id and pv.tenant_id = sb.tenant_id
   where pv.product_id = :'atomic_product_id'),
  'atomic product creation applies initial stock in same transaction'
);
\echo '  atomic product + initial stock OK'


-- P1 regression: dashboard revenue and gross profit reflect partial returns.
select tst.login(null);
set role service_role;
insert into public.sale_returns (
  tenant_id, sale_id, return_number, branch_id, warehouse_id, refund_amount,
  refund_method_id, reason, restock, created_by
)
select :'tenant_a', s.id, 'RET-P0-TEST-001', :'branch_a', :'wh_a', 250000,
       :'pm_qris_a', 'Retur sebagian untuk pengujian dashboard', true,
       '00000000-0000-0000-0000-0000000000a1'
from public.sales s where s.client_tx_id = '40000000-0000-0000-0000-000000000002';

insert into public.sale_return_items (
  tenant_id, sale_return_id, sale_item_id, variant_id, quantity, refund_amount
)
select :'tenant_a', r.id, si.id, si.variant_id, 1, 250000
from public.sale_returns r
join public.sales s on s.id = r.sale_id and s.tenant_id = r.tenant_id
join public.sale_items si on si.sale_id = s.id and si.tenant_id = s.tenant_id
where r.return_number = 'RET-P0-TEST-001'
  and s.client_tx_id = '40000000-0000-0000-0000-000000000002';

update public.sale_items
set returned_quantity = 1
where sale_id = (select id from public.sales where client_tx_id = '40000000-0000-0000-0000-000000000002')
  and tenant_id = :'tenant_a';

select tst.login('00000000-0000-0000-0000-0000000000a1');
select public.dashboard_summary(:'tenant_a', current_date - 1, current_date + 1) as dash_returns \gset
select tst.assert((:'dash_returns'::jsonb ->> 'revenue')::bigint = 950000, 'dashboard revenue is net of refund');
select tst.assert((:'dash_returns'::jsonb ->> 'refunds')::bigint = 250000, 'dashboard reports refund amount');
select tst.assert((:'dash_returns'::jsonb ->> 'gross_profit')::bigint = 350000, 'gross profit reverses returned profit, not full refund');
select tst.assert(
  ((:'dash_returns'::jsonb -> 'top_products' -> 0 ->> 'quantity')::numeric) = 4,
  'top product quantity excludes returned units'
);
\echo '  dashboard return accounting OK'


-- P2 regression: shared database rate limiter increments atomically.
select tst.login(null);
set role service_role;
select hit_count as shared_rate_hit_1 from public.consume_rate_limit(repeat('a', 64), 10000) \gset
select hit_count as shared_rate_hit_2 from public.consume_rate_limit(repeat('a', 64), 10000) \gset
select tst.assert(:'shared_rate_hit_1'::integer = 1, 'shared rate limit starts at one');
select tst.assert(:'shared_rate_hit_2'::integer = 2, 'shared rate limit increments on next request');
reset role;
\echo '  shared rate limiter OK'


-- P0 regression: stock balances are visible to POS only in assigned branches.
select tst.login(null);
set role service_role;
update public.subscriptions
set plan_id = (select id from public.plans where code = 'pro')
where tenant_id = :'tenant_a';
insert into public.branches (tenant_id, code, name)
values (:'tenant_a', 'BRANCH-B', 'Cabang Dua')
returning id as branch_b \gset
insert into public.warehouses (tenant_id, branch_id, code, name, is_default, status)
values (:'tenant_a', :'branch_b', 'WH-B', 'Gudang Cabang Dua', true, 'active')
returning id as wh_b \gset
update public.tenant_users
set all_branches = false
where tenant_id = :'tenant_a' and user_id = '00000000-0000-0000-0000-0000000000a2';
insert into public.tenant_user_branches (tenant_id, tenant_user_id, branch_id)
select tenant_id, id, :'branch_a'
from public.tenant_users
where tenant_id = :'tenant_a' and user_id = '00000000-0000-0000-0000-0000000000a2'
on conflict do nothing;
select public.adjust_stock(
  :'tenant_a', '00000000-0000-0000-0000-0000000000a1', :'wh_b',
  '20000000-0000-0000-0000-000000000001', 'adjustment_in', 1, 'Branch RLS test'
);
select tst.login('00000000-0000-0000-0000-0000000000a2');
select tst.assert(
  (select count(*) = 0 from public.stock_balances where tenant_id = :'tenant_a' and warehouse_id = :'wh_b'),
  'cashier cannot read stock balance from an unassigned branch'
);
select tst.assert(
  (select count(*) > 0 from public.stock_balances where tenant_id = :'tenant_a' and warehouse_id = :'wh_a'),
  'cashier can read stock balance in assigned POS branch without inventory.view'
);
\echo '  branch-scoped stock RLS OK'
