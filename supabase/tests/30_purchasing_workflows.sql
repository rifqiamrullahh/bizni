-- Purchasing workflows: partial receipt, retry-safe payment, supplier return.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create schema if not exists tst;
create or replace function tst.assert(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'ASSERTION FAILED: %', p_msg; end if;
end $$;
create or replace function tst.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false);
  if p_uid is null then execute 'reset role'; else execute 'set role authenticated'; end if;
end $$;

select tst.login('00000000-0000-0000-0000-0000000000a1');
select id as tenant_id from public.tenants where slug = 'toko-batik-a' \gset
select id as branch_id from public.branches where tenant_id = :'tenant_id' limit 1 \gset
select id as warehouse_id from public.warehouses where tenant_id = :'tenant_id' and branch_id = :'branch_id' and is_default = true limit 1 \gset
select id as variant_id from public.product_variants where tenant_id = :'tenant_id' and sku = 'BTK-001' \gset
select id as cash_method from public.payment_methods where tenant_id = :'tenant_id' and type = 'cash' \gset

insert into public.suppliers(tenant_id, name) values (:'tenant_id', 'Supplier Test') returning id as supplier_id \gset
insert into public.purchases(tenant_id, supplier_id, branch_id, warehouse_id, po_number, status,
  subtotal, grand_total, created_by)
values (:'tenant_id', :'supplier_id', :'branch_id', :'warehouse_id', 'PO-TEST-001', 'ordered',
  30000, 30000, auth.uid()) returning id as purchase_id \gset
insert into public.purchase_items(tenant_id, purchase_id, variant_id, quantity, unit_cost, line_total)
values (:'tenant_id', :'purchase_id', :'variant_id', 3, 10000, 30000)
returning id as purchase_item_id \gset
select coalesce((select quantity from public.stock_balances where warehouse_id = :'warehouse_id' and variant_id = :'variant_id'), 0) as opening_stock \gset
select set_config('test.opening_stock', :'opening_stock', false);

select tst.login(null);
set role service_role;

select public.receive_purchase(:'tenant_id', '00000000-0000-0000-0000-0000000000a1',
  :'purchase_id', '50000000-0000-0000-0000-000000000001',
  jsonb_build_array(jsonb_build_object('purchase_item_id', :'purchase_item_id', 'quantity', 2)), 'Penerimaan pertama') as receipt1 \gset
select tst.assert((:'receipt1'::jsonb ->> 'duplicate')::boolean = false, 'first receipt applied');
select tst.assert((select received_quantity = 2 from public.purchase_items where id = :'purchase_item_id'), 'partial received quantity');
select tst.assert((select status = 'partially_received' from public.purchases where id = :'purchase_id'), 'partial purchase status');

select public.receive_purchase(:'tenant_id', '00000000-0000-0000-0000-0000000000a1',
  :'purchase_id', '50000000-0000-0000-0000-000000000001',
  jsonb_build_array(jsonb_build_object('purchase_item_id', :'purchase_item_id', 'quantity', 2)), 'Retry') as receipt_retry \gset
select tst.assert((:'receipt_retry'::jsonb ->> 'duplicate')::boolean, 'receipt retry is duplicate');
select tst.assert((select received_quantity = 2 from public.purchase_items where id = :'purchase_item_id'), 'receipt retry does not double stock');

select public.receive_purchase(:'tenant_id', '00000000-0000-0000-0000-0000000000a1',
  :'purchase_id', '50000000-0000-0000-0000-000000000002',
  jsonb_build_array(jsonb_build_object('purchase_item_id', :'purchase_item_id', 'quantity', 1)), null) as receipt2 \gset
select tst.assert((select received_quantity = 3 from public.purchase_items where id = :'purchase_item_id'), 'all units received');
select tst.assert((select status = 'received' from public.purchases where id = :'purchase_id'), 'purchase completed');

select public.pay_purchase(:'tenant_id', '00000000-0000-0000-0000-0000000000a1',
  :'purchase_id', '50000000-0000-0000-0000-000000000003', :'cash_method', 10000, 'DP') as payment1 \gset
select tst.assert((:'payment1'::jsonb ->> 'paid_amount')::bigint = 10000, 'first payment updates balance');
select public.pay_purchase(:'tenant_id', '00000000-0000-0000-0000-0000000000a1',
  :'purchase_id', '50000000-0000-0000-0000-000000000003', :'cash_method', 10000, 'Retry') as payment_retry \gset
select tst.assert((:'payment_retry'::jsonb ->> 'duplicate')::boolean, 'payment retry is duplicate');
select tst.assert((select paid_amount = 10000 from public.purchases where id = :'purchase_id'), 'payment retry does not double count');
select public.pay_purchase(:'tenant_id', '00000000-0000-0000-0000-0000000000a1',
  :'purchase_id', '50000000-0000-0000-0000-000000000004', :'cash_method', 20000, null);
select tst.assert((select payment_status = 'paid' and paid_amount = 30000 from public.purchases where id = :'purchase_id'), 'supplier fully paid');

select public.return_purchase(:'tenant_id', '00000000-0000-0000-0000-0000000000a1',
  :'purchase_id', '50000000-0000-0000-0000-000000000005',
  jsonb_build_array(jsonb_build_object('purchase_item_id', :'purchase_item_id', 'quantity', 1)), 'Barang cacat') as ret1 \gset
select tst.assert((:'ret1'::jsonb ->> 'total_amount')::bigint = 10000, 'return amount calculated');
select tst.assert(
  (select quantity = current_setting('test.opening_stock')::numeric + 2 from public.stock_balances where warehouse_id = :'warehouse_id' and variant_id = :'variant_id')
  and (select quantity = -1 and balance_after = current_setting('test.opening_stock')::numeric + 2
       from public.stock_movements where reference_id = (:'ret1'::jsonb ->> 'return_id')::uuid and movement_type = 'purchase_return'),
  'return reduces stock by the returned quantity');
select tst.assert((select returned_amount = 10000 and supplier_credit_amount = 10000 and balance = 0 and payment_status = 'paid'
  from public.purchases where id = :'purchase_id'), 'return creates supplier credit after full payment');
select public.return_purchase(:'tenant_id', '00000000-0000-0000-0000-0000000000a1',
  :'purchase_id', '50000000-0000-0000-0000-000000000005',
  jsonb_build_array(jsonb_build_object('purchase_item_id', :'purchase_item_id', 'quantity', 1)), 'Retry') as ret_retry \gset
select tst.assert((:'ret_retry'::jsonb ->> 'duplicate')::boolean, 'return retry is duplicate');
select tst.assert((select count(*) = 1 from public.purchase_returns where purchase_id = :'purchase_id'), 'return retry does not create another return');

select public.create_purchase(:'tenant_id', '00000000-0000-0000-0000-0000000000a1',
  '50000000-0000-0000-0000-000000000007', :'supplier_id', :'branch_id', :'warehouse_id',
  jsonb_build_array(jsonb_build_object('variant_id', :'variant_id', 'quantity', 2, 'unit_cost', 10000)),
  null, 'Pesanan melalui RPC') as created_order \gset
select tst.assert((:'created_order'::jsonb ->> 'duplicate')::boolean = false, 'new purchase order created');
select tst.assert((select status = 'ordered' and grand_total = 20000 from public.purchases
  where id = (:'created_order'::jsonb ->> 'purchase_id')::uuid), 'purchase order total and status');
select public.create_purchase(:'tenant_id', '00000000-0000-0000-0000-0000000000a1',
  '50000000-0000-0000-0000-000000000007', :'supplier_id', :'branch_id', :'warehouse_id',
  jsonb_build_array(jsonb_build_object('variant_id', :'variant_id', 'quantity', 2, 'unit_cost', 10000)),
  null, 'Retry') as created_retry \gset
select tst.assert((:'created_retry'::jsonb ->> 'duplicate')::boolean = true, 'purchase creation retry is idempotent');

-- Reusing an idempotency key from another branch must never disclose its order.
-- This test needs one extra fixture branch; keep the cap change isolated to the
-- disposable CI database so the purchase test does not depend on other tests.
update public.plans set max_branches = greatest(max_branches, 3) where code = 'trial';
insert into public.branches(tenant_id, code, name)
select :'tenant_id', 'BR-SEC', 'Cabang Uji Keamanan' returning id as branch_b \gset
insert into public.warehouses(tenant_id, branch_id, code, name)
values (:'tenant_id', :'branch_b', 'WH-SEC', 'Gudang Cabang Uji');
do $$ begin
  perform public.create_purchase(
    (select id from public.tenants where slug = 'toko-batik-a'),
    '00000000-0000-0000-0000-0000000000a1',
    '50000000-0000-0000-0000-000000000007',
    (select id from public.suppliers where tenant_id = (select id from public.tenants where slug = 'toko-batik-a') and name = 'Supplier Test'),
    (select id from public.branches where code = 'BR-SEC'),
    (select id from public.warehouses where code = 'WH-SEC'),
    jsonb_build_array(jsonb_build_object('variant_id',
      (select id from public.product_variants where sku = 'BTK-001' and tenant_id = (select id from public.tenants where slug = 'toko-batik-a')),
      'quantity', 1, 'unit_cost', 10000)), null, null);
  raise exception 'expected cross-branch idempotency rejection';
exception when sqlstate '23505' then null;
end $$;

do $$ begin
  perform public.return_purchase(
    (select id from public.tenants where slug = 'toko-batik-a'), '00000000-0000-0000-0000-0000000000a1',
    (select id from public.purchases where po_number = 'PO-TEST-001'),
    '50000000-0000-0000-0000-000000000006',
    jsonb_build_array(jsonb_build_object('purchase_item_id',
      (select id from public.purchase_items where purchase_id = (select id from public.purchases where po_number = 'PO-TEST-001')),
      'quantity', 3)), 'Over return');
  raise exception 'expected failure';
exception when sqlstate '22023' then null;
end $$;

reset role;
select tst.login(null);
\echo '  purchasing workflows OK'
