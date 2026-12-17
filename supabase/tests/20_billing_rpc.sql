-- Billing hardening integration tests (migrations 0014 + 0015).
--
-- Covers the portable checks from the manual staging harness:
--   * catalog shape, ACL and calendar helpers (C*)
--   * API-shaped requests, atomic verification, recovery, force, snapshots,
--     fail-closed evidence handling and RLS (G*)
--
-- Runs on a fresh database created by scripts/db-test.sh after every
-- migration. Concurrency lives in scripts/db-test-concurrency.sh because it
-- needs two independent sessions.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
set timezone = 'UTC';

truncate bt.results;

-- =====================================================================
-- Catalog: indexes, triggers, RLS, permissions, calendar helpers
-- =====================================================================

-- One pending manual payment per tenant -------------------------------
select bt.expect_true('C01.pending_index_valid', $q$
  select i.indisvalid and i.indisready and i.indislive and i.indisunique
  from pg_index i
  join pg_class c on c.oid = i.indexrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'idx_sub_payments_one_pending_manual'
$q$);

select bt.expect('C02.pending_index_definition', $q$
  select i.indnatts::text || '|' ||
         (i.indkey[0] = (select a.attnum from pg_attribute a
                          where a.attrelid = i.indrelid and a.attname = 'tenant_id'))::text || '|' ||
         (pg_get_expr(i.indpred, i.indrelid) like '%provider%manual%')::text || '|' ||
         (pg_get_expr(i.indpred, i.indrelid) like '%status%pending%')::text
  from pg_index i
  join pg_class c on c.oid = i.indexrelid
  where c.relname = 'idx_sub_payments_one_pending_manual'
$q$, '1|true|true|true');

-- plans.code: NOT NULL, unique, immutable -----------------------------
select bt.expect_true('C03.plans_code_not_null', $q$
  select attnotnull from pg_attribute
  where attrelid = 'public.plans'::regclass and attname = 'code' and not attisdropped
$q$);

select bt.expect_true('C04.plans_code_unique_index', $q$
  select app.app_unique_single_col_ok('public.plans'::regclass, 'code')
$q$);

select bt.expect_true('C05.plans_code_constraint', $q$
  select exists (
    select 1 from pg_constraint
     where conrelid = 'public.plans'::regclass and contype = 'u' and conname = 'plans_code_key')
$q$);

select bt.expect_error('C06.plan_code_immutable', $q$
  update public.plans set code = 'basic-renamed' where code = 'basic'
$q$, '22023');

select bt.expect_error('C07.plan_code_duplicate', $q$
  insert into public.plans (code, name) values ('basic', 'Dup')
$q$, '23505');

select bt.expect_error('C08.plan_code_null', $q$
  insert into public.plans (code, name) values (null, 'Null')
$q$, '23502');

-- Triggers (bit mask = tgtype & 127) ----------------------------------
select bt.expect('C10.trg_sub_payments_updated', $q$
  select (tgtype & 127)::text from pg_trigger
   where tgrelid = 'public.subscription_payments'::regclass and tgname = 'trg_sub_payments_updated'
$q$, '19');

select bt.expect('C11.trg_payment_insert_guard', $q$
  select (tgtype & 127)::text from pg_trigger
   where tgrelid = 'public.subscription_payments'::regclass and tgname = 'trg_payment_insert_guard'
$q$, '7');

select bt.expect('C12.trg_payment_insert_guard_enabled', $q$
  select (tgenabled = 'O')::text from pg_trigger
   where tgrelid = 'public.subscription_payments'::regclass and tgname = 'trg_payment_insert_guard'
$q$, 'true');

select bt.expect('C13.trg_audit_subscriptions', $q$
  select (tgtype & 127)::text from pg_trigger
   where tgrelid = 'public.subscriptions'::regclass and tgname = 'trg_audit_subscriptions'
$q$, '29');

select bt.expect('C14.trg_audit_logs_immutable', $q$
  select (tgtype & 127)::text from pg_trigger
   where tgrelid = 'public.audit_logs'::regclass and tgname = 'trg_audit_logs_immutable'
$q$, '27');

select bt.expect('C15.trg_plans_code_immutable', $q$
  select (tgtype & 127)::text from pg_trigger
   where tgrelid = 'public.plans'::regclass and tgname = 'trg_plans_code_immutable'
$q$, '19');

-- RLS -----------------------------------------------------------------
select bt.expect_true('C20.rls_subscriptions', $q$
  select relrowsecurity from pg_class where oid = 'public.subscriptions'::regclass
$q$);

select bt.expect_true('C21.rls_subscription_payments', $q$
  select relrowsecurity from pg_class where oid = 'public.subscription_payments'::regclass
$q$);

select bt.expect('C22.policy_subscriptions_select', $q$
  select count(*)::text from pg_policies
   where schemaname = 'public' and tablename = 'subscriptions'
     and policyname = 'subscriptions_select' and cmd = 'SELECT' and 'authenticated' = any(roles)
$q$, '1');

select bt.expect('C23.policy_payments_select', $q$
  select count(*)::text from pg_policies
   where schemaname = 'public' and tablename = 'subscription_payments'
     and policyname = 'subscription_payments_select' and cmd = 'SELECT' and 'authenticated' = any(roles)
$q$, '1');

select bt.expect('C24.payments_no_write_policy', $q$
  select count(*)::text from pg_policies
   where schemaname = 'public' and tablename = 'subscription_payments'
     and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
$q$, '0');

-- Function permissions -------------------------------------------------
select bt.expect('C30.wrapper_exec_service_role', $q$
  select has_function_privilege('service_role',
    'public.verify_manual_payment(uuid,text,boolean)', 'execute')::text
$q$, 'true');

select bt.expect('C31.wrapper_exec_authenticated', $q$
  select has_function_privilege('authenticated',
    'public.verify_manual_payment(uuid,text,boolean)', 'execute')::text
$q$, 'false');

select bt.expect('C32.wrapper_exec_anon', $q$
  select has_function_privilege('anon',
    'public.verify_manual_payment(uuid,text,boolean)', 'execute')::text
$q$, 'false');

select bt.expect('C33.wrapper_no_public_grant', $q$
  select (coalesce(proacl::text, '') !~ '(^|,)=X/')::text
  from pg_proc where oid = 'public.verify_manual_payment(uuid,text,boolean)'::regprocedure
$q$, 'true');

select bt.expect('C34.app_impl_not_callable', $q$
  select has_function_privilege('service_role',
    'app.verify_manual_payment(uuid,text,boolean)', 'execute')::text
$q$, 'false');

select bt.expect('C35.app_fields_not_callable', $q$
  select has_function_privilege('service_role',
    'app.app_payment_fields(jsonb)', 'execute')::text
$q$, 'false');

select bt.expect('C36.app_month_helper_not_callable', $q$
  select has_function_privilege('service_role',
    'app.app_add_months_utc(timestamptz,integer)', 'execute')::text
$q$, 'false');

select bt.expect('C37.app_guard_not_callable', $q$
  select has_function_privilege('authenticated',
    'app.app_guard_payment_insert()', 'execute')::text
$q$, 'false');

-- Schema permissions ---------------------------------------------------
select bt.expect('C40.app_schema_usage_anon', $q$
  select has_schema_privilege('anon', 'app', 'usage')::text
$q$, 'false');

select bt.expect('C41.app_schema_usage_authenticated', $q$
  select has_schema_privilege('authenticated', 'app', 'usage')::text
$q$, 'true');

select bt.expect('C42.app_schema_usage_service_role', $q$
  select has_schema_privilege('service_role', 'app', 'usage')::text
$q$, 'true');

select bt.expect('C43.public_schema_usage_anon', $q$
  select has_schema_privilege('anon', 'public', 'usage')::text
$q$, 'true');

-- Table permissions ----------------------------------------------------
select bt.expect('C50.payments_svc_insert', $q$
  select has_table_privilege('service_role', 'public.subscription_payments', 'insert')::text
$q$, 'true');
select bt.expect('C51.payments_svc_select', $q$
  select has_table_privilege('service_role', 'public.subscription_payments', 'select')::text
$q$, 'true');
select bt.expect('C52.payments_svc_no_update', $q$
  select has_table_privilege('service_role', 'public.subscription_payments', 'update')::text
$q$, 'false');
select bt.expect('C53.payments_svc_no_delete', $q$
  select has_table_privilege('service_role', 'public.subscription_payments', 'delete')::text
$q$, 'false');
select bt.expect('C54.payments_svc_no_truncate', $q$
  select has_table_privilege('service_role', 'public.subscription_payments', 'truncate')::text
$q$, 'false');
select bt.expect('C55.payments_svc_no_references', $q$
  select has_table_privilege('service_role', 'public.subscription_payments', 'references')::text
$q$, 'false');
select bt.expect('C56.payments_svc_no_trigger', $q$
  select has_table_privilege('service_role', 'public.subscription_payments', 'trigger')::text
$q$, 'false');

select bt.expect('C60.payments_auth_select', $q$
  select has_table_privilege('authenticated', 'public.subscription_payments', 'select')::text
$q$, 'true');
select bt.expect('C61.payments_auth_no_insert', $q$
  select has_table_privilege('authenticated', 'public.subscription_payments', 'insert')::text
$q$, 'false');
select bt.expect('C62.payments_auth_no_update', $q$
  select has_table_privilege('authenticated', 'public.subscription_payments', 'update')::text
$q$, 'false');
select bt.expect('C63.payments_auth_no_delete', $q$
  select has_table_privilege('authenticated', 'public.subscription_payments', 'delete')::text
$q$, 'false');

select bt.expect('C64.payments_anon_no_select', $q$
  select has_table_privilege('anon', 'public.subscription_payments', 'select')::text
$q$, 'false');

select bt.expect('C70.subs_svc_select', $q$
  select has_table_privilege('service_role', 'public.subscriptions', 'select')::text
$q$, 'true');
select bt.expect('C71.subs_svc_no_insert', $q$
  select has_table_privilege('service_role', 'public.subscriptions', 'insert')::text
$q$, 'false');
select bt.expect('C72.subs_svc_no_update', $q$
  select has_table_privilege('service_role', 'public.subscriptions', 'update')::text
$q$, 'false');
select bt.expect('C73.subs_svc_no_delete', $q$
  select has_table_privilege('service_role', 'public.subscriptions', 'delete')::text
$q$, 'false');

select bt.expect('C74.subs_auth_select', $q$
  select has_table_privilege('authenticated', 'public.subscriptions', 'select')::text
$q$, 'true');
select bt.expect('C75.subs_auth_no_update', $q$
  select has_table_privilege('authenticated', 'public.subscriptions', 'update')::text
$q$, 'false');

select bt.expect('C76.subs_anon_no_select', $q$
  select has_table_privilege('anon', 'public.subscriptions', 'select')::text
$q$, 'false');

-- Calendar-month helpers -----------------------------------------------
select bt.expect('C80.add_months_day_clamp', $q$
  select app.app_add_months_utc('2035-01-31T10:00:00Z', 1)::text
$q$, '2035-02-28 10:00:00+00');

select bt.expect('C81.add_months_year_rollover', $q$
  select app.app_add_months_utc('2034-12-31T10:00:00Z', 1)::text
$q$, '2035-01-31 10:00:00+00');

select bt.expect('C82.add_months_leap_year', $q$
  select app.app_add_months_utc('2036-01-31T10:00:00Z', 1)::text
$q$, '2036-02-29 10:00:00+00');

select bt.expect_error('C83.add_months_zero', $q$
  select app.app_add_months_utc('2035-01-31T10:00:00Z', 0)
$q$, '22023');

select bt.expect_error('C84.add_months_13', $q$
  select app.app_add_months_utc('2035-01-31T10:00:00Z', 13)
$q$, '22023');

select bt.expect('C85.next_period_end_floor_to_now', $q$
  select app.app_next_period_end('2020-01-01T00:00:00Z', 1, '2035-01-31T10:00:00Z')::text
$q$, '2035-02-28 10:00:00+00');

select bt.expect('C86.next_period_end_from_future_end', $q$
  select app.app_next_period_end('2035-01-31T10:00:00Z', 2, '2035-01-20T00:00:00Z')::text
$q$, '2035-03-31 10:00:00+00');

select bt.expect('C87.is_applied_requires_both', $q$
  select app.app_is_payment_applied(
    '{"applied_at":"2035-01-01T00:00:00Z","applied_period_end":"2035-02-01T00:00:00Z"}'::jsonb)::text
$q$, 'true');

select bt.expect('C88.is_applied_end_only_false', $q$
  select app.app_is_payment_applied(
    '{"applied_period_end":"2035-02-01T00:00:00Z"}'::jsonb)::text
$q$, 'false');

-- =====================================================================
-- Billing flow
-- =====================================================================

-- Setup: onboarding through the real RPC (proves create_tenant still works
-- after 0015 revokes direct subscription writes), then pin the period.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000e001', 'billing-rpc-owner@test.id', now(), '{"full_name":"Billing Owner"}'),
  ('00000000-0000-0000-0000-00000000e002', 'billing-rpc-other@test.id', now(), '{"full_name":"Billing Other"}')
on conflict (id) do nothing;

-- Match the current signup contract: reserve Owner username/PIN before
-- create_tenant attaches the operational staff identity.
set role service_role;
select public.reserve_owner_credentials(
  '00000000-0000-0000-0000-00000000e001',
  'billing-rpc-owner@test.id',
  'billing-owner',
  '123456'
);
reset role;

select bt.login('00000000-0000-0000-0000-00000000e001');
select public.create_tenant('Billing RPC', 'billing-rpc', 'retail', 'Pusat');
select bt.login(null);
select set_config('request.jwt.claim.sub', '', false);

select bt.expect('G00.onboarding_trial', $q$
  select s.status || '|' || p.code
    from public.subscriptions s
    join public.plans p on p.id = s.plan_id
   where s.tenant_id = (select id from public.tenants where slug = 'billing-rpc')
$q$, 'trialing|trial');

update public.subscriptions
   set current_period_start = '2035-01-01T10:00:00Z',
       current_period_end   = '2035-01-31T10:00:00Z'
 where tenant_id = (select id from public.tenants where slug = 'billing-rpc');

-- G01-G04: request creation + INSERT guard -----------------------------
set role service_role;
select bt.new_pending('billing-rpc', 'STG-0001', 'basic', 1, 99000);
reset role;

select bt.expect('G01.pending_row', $q$
  select status || '|' || coalesce(paid_at::text, 'null')
    from public.subscription_payments where provider_reference = 'STG-0001'
$q$, 'pending|null');

set role service_role;
select bt.expect_error('G02.guard_rejects_paid_insert', $q$
  insert into public.subscription_payments
    (tenant_id, subscription_id, plan_id, provider, provider_reference,
     amount, status, period_months, raw_payload, paid_at)
  select s.tenant_id, s.id, p.id, 'manual', 'STG-GUARD-PAID', 99000, 'paid', 1, '{}'::jsonb, now()
    from public.subscriptions s
    join public.tenants t on t.id = s.tenant_id
    join public.plans p on p.code = 'basic'
   where t.slug = 'billing-rpc'
$q$, 'P0001');

select bt.expect_error('G03.guard_rejects_applied_marker', $q$
  insert into public.subscription_payments
    (tenant_id, subscription_id, plan_id, provider, provider_reference,
     amount, status, period_months, raw_payload)
  select s.tenant_id, s.id, p.id, 'manual', 'STG-GUARD-MARK', 99000, 'pending', 1,
         '{"applied_at":"2035-01-01T00:00:00Z"}'::jsonb
    from public.subscriptions s
    join public.tenants t on t.id = s.tenant_id
    join public.plans p on p.code = 'basic'
   where t.slug = 'billing-rpc'
$q$, 'P0001');

select bt.expect_error('G04.one_pending_per_tenant', $q$
  insert into public.subscription_payments
    (tenant_id, subscription_id, plan_id, provider, provider_reference,
     amount, status, period_months, raw_payload)
  select s.tenant_id, s.id, p.id, 'manual', 'STG-DUP-1', 99000, 'pending', 1,
         '{"source":"langganan"}'::jsonb
    from public.subscriptions s
    join public.tenants t on t.id = s.tenant_id
    join public.plans p on p.code = 'basic'
   where t.slug = 'billing-rpc'
$q$, '23505');
reset role;

-- G05: first verification (2035-01-31 + 1 month, February clamp) -------
set role service_role;
select bt.expect('G05.rpc_result', $q$
  select concat_ws('|', r ->> 'status', ((r ->> 'final_end')::timestamptz)::text,
                        r ->> 'forced', r ->> 'recovered_payment_count')
    from (select public.verify_manual_payment(
            (select id from public.subscription_payments where provider_reference = 'STG-0001'),
            'op-stage') as r) s
$q$, 'applied|2035-02-28 10:00:00+00|false|0');
reset role;

select bt.expect('G05.subscription_state', $q$
  select s.status || '|' || p.code || '|' || s.current_period_end::text
    from public.subscriptions s join public.plans p on p.id = s.plan_id
   where s.tenant_id = (select id from public.tenants where slug = 'billing-rpc')
$q$, 'active|basic|2035-02-28 10:00:00+00');

select bt.expect('G05.applied_markers', $q$
  select status || '|' ||
         (raw_payload ->> 'applied_at' is not null)::text || '|' ||
         ((raw_payload ->> 'applied_period_end')::timestamptz = '2035-02-28T10:00:00Z')::text
    from public.subscription_payments where provider_reference = 'STG-0001'
$q$, 'paid|true|true');

-- G06: idempotent re-verification --------------------------------------
set role service_role;
select bt.expect('G06.idempotent', $q$
  select concat_ws('|', r ->> 'status', ((r ->> 'final_end')::timestamptz)::text)
    from (select public.verify_manual_payment(
            (select id from public.subscription_payments where provider_reference = 'STG-0001'),
            'op-stage') as r) s
$q$, 'already_applied|2035-02-28 10:00:00+00');
reset role;

select bt.expect('G06.no_second_extension', $q$
  select current_period_end::text from public.subscriptions
   where tenant_id = (select id from public.tenants where slug = 'billing-rpc')
$q$, '2035-02-28 10:00:00+00');

-- G07: recovery of a paid-but-unapplied row (interrupted verify) -------
set role service_role;
select bt.new_pending('billing-rpc', 'STG-0002', 'basic', 2, 198000);
reset role;

update public.subscription_payments
   set status = 'paid', paid_at = '2035-02-01T00:00:00Z',
       raw_payload = raw_payload || jsonb_build_object('applied_period_end', '2035-04-28T10:00:00Z')
 where provider_reference = 'STG-0002';

-- Recovery must never change plan_id: temporarily point the subscription at
-- the trial plan and verify the basic-plan payment does not overwrite it.
update public.subscriptions
   set plan_id = (select id from public.plans where code = 'trial')
 where tenant_id = (select id from public.tenants where slug = 'billing-rpc');

set role service_role;
select bt.expect('G07.recovered', $q$
  select concat_ws('|', r ->> 'status', ((r ->> 'final_end')::timestamptz)::text,
                        r ->> 'recovered_payment_count')
    from (select public.verify_manual_payment(
            (select id from public.subscription_payments where provider_reference = 'STG-0002'),
            'op-stage') as r) s
$q$, 'recovered|2035-04-28 10:00:00+00|1');
reset role;

select bt.expect('G07.recovery_keeps_plan', $q$
  select p.code from public.subscriptions s join public.plans p on p.id = s.plan_id
   where s.tenant_id = (select id from public.tenants where slug = 'billing-rpc')
$q$, 'trial');

select bt.expect('G07.end_is_max_applied', $q$
  select current_period_end::text from public.subscriptions
   where tenant_id = (select id from public.tenants where slug = 'billing-rpc')
$q$, '2035-04-28 10:00:00+00');

select bt.expect('G07.recovery_markers', $q$
  select (raw_payload ->> 'recovered_by') || '|' || (raw_payload ->> 'applied_at' is not null)::text
    from public.subscription_payments where provider_reference = 'STG-0002'
$q$, 'op-stage|true');

-- G08: older payment returns the global max, no extension --------------
set role service_role;
select bt.expect('G08.old_payment_no_extension', $q$
  select concat_ws('|', r ->> 'status', ((r ->> 'final_end')::timestamptz)::text)
    from (select public.verify_manual_payment(
            (select id from public.subscription_payments where provider_reference = 'STG-0001'),
            'op-stage') as r) s
$q$, 'already_applied|2035-04-28 10:00:00+00');
reset role;

-- G09-G10: two sequential payments -------------------------------------
set role service_role;
select bt.new_pending('billing-rpc', 'STG-0003', 'basic', 1, 99000);
select bt.expect('G09.sequential_first', $q$
  select concat_ws('|', r ->> 'status', ((r ->> 'final_end')::timestamptz)::text)
    from (select public.verify_manual_payment(
            (select id from public.subscription_payments where provider_reference = 'STG-0003'),
            'op-stage') as r) s
$q$, 'applied|2035-05-28 10:00:00+00');

select bt.new_pending('billing-rpc', 'STG-0004', 'basic', 1, 99000);
select bt.expect('G10.sequential_second', $q$
  select concat_ws('|', r ->> 'status', ((r ->> 'final_end')::timestamptz)::text)
    from (select public.verify_manual_payment(
            (select id from public.subscription_payments where provider_reference = 'STG-0004'),
            'op-stage') as r) s
$q$, 'applied|2035-06-28 10:00:00+00');
reset role;

-- G11: suspended tenant — blocked without force, reactivated with force
update public.subscriptions
   set status = 'suspended', cancel_at = now()
 where tenant_id = (select id from public.tenants where slug = 'billing-rpc');

set role service_role;
select bt.new_pending('billing-rpc', 'STG-0005', 'basic', 1, 99000);
select bt.expect_error('G11.suspended_blocked', $q$
  select public.verify_manual_payment(
    (select id from public.subscription_payments where provider_reference = 'STG-0005'), 'op-stage')
$q$, 'P0004');
reset role;

select bt.expect('G11.blocked_wrote_nothing', $q$
  select s.status || '|' || (s.cancel_at is not null)::text || '|' ||
         (select status from public.subscription_payments where provider_reference = 'STG-0005') || '|' ||
         s.current_period_end::text
    from public.subscriptions s
   where s.tenant_id = (select id from public.tenants where slug = 'billing-rpc')
$q$, 'suspended|true|pending|2035-06-28 10:00:00+00');

set role service_role;
select bt.expect('G11.forced_reactivation', $q$
  select concat_ws('|', r ->> 'status', ((r ->> 'final_end')::timestamptz)::text,
                        r ->> 'forced')
    from (select public.verify_manual_payment(
            (select id from public.subscription_payments where provider_reference = 'STG-0005'),
            'op-stage', true) as r) s
$q$, 'applied|2035-07-28 10:00:00+00|true');
reset role;

select bt.expect('G11.reactivated_state', $q$
  select s.status || '|' || (s.cancel_at is null)::text || '|' || p.code || '|' || s.current_period_end::text
    from public.subscriptions s join public.plans p on p.id = s.plan_id
   where s.tenant_id = (select id from public.tenants where slug = 'billing-rpc')
$q$, 'active|true|basic|2035-07-28 10:00:00+00');

select bt.expect('G11.force_markers', $q$
  select (raw_payload ->> 'force_reactivated') || '|' || (raw_payload ->> 'force_by')
    from public.subscription_payments where provider_reference = 'STG-0005'
$q$, 'true|op-stage');

-- G12: inactive plan is still verifiable -------------------------------
update public.plans set is_active = false where code = 'pro';

set role service_role;
select bt.new_pending('billing-rpc', 'STG-0006', 'pro', 1, 249000);
select bt.expect('G12.inactive_plan_verifiable', $q$
  select concat_ws('|', r ->> 'status', ((r ->> 'final_end')::timestamptz)::text)
    from (select public.verify_manual_payment(
            (select id from public.subscription_payments where provider_reference = 'STG-0006'),
            'op-stage') as r) s
$q$, 'applied|2035-08-28 10:00:00+00');
reset role;

select bt.expect('G12.plan_switched', $q$
  select p.code from public.subscriptions s join public.plans p on p.id = s.plan_id
   where s.tenant_id = (select id from public.tenants where slug = 'billing-rpc')
$q$, 'pro');

update public.plans set is_active = true where code = 'pro';

-- G13: unknown payment / non-manual provider ---------------------------
set role service_role;
select bt.expect_error('G13.not_found', $q$
  select public.verify_manual_payment('11111111-1111-1111-1111-111111111111', 'op-stage')
$q$, '22023');

insert into public.subscription_payments
  (tenant_id, subscription_id, plan_id, provider, provider_reference,
   amount, status, period_months, raw_payload)
select s.tenant_id, s.id, p.id, 'midtrans', 'STG-MIDTRANS-1', 99000, 'pending', 1,
       '{"source":"gateway"}'::jsonb
  from public.subscriptions s
  join public.tenants t on t.id = s.tenant_id
  join public.plans p on p.code = 'basic'
 where t.slug = 'billing-rpc';

select bt.expect_error('G13.wrong_provider', $q$
  select public.verify_manual_payment(
    (select id from public.subscription_payments where provider_reference = 'STG-MIDTRANS-1'), 'op-stage')
$q$, '22023');
reset role;

-- G14: legacy 5-field snapshot is rejected, never guessed --------------
set role service_role;
insert into public.subscription_payments
  (tenant_id, subscription_id, plan_id, provider, provider_reference,
   amount, status, period_months, raw_payload)
select s.tenant_id, s.id, p.id, 'manual', 'STG-LEGACY-1', 99000, 'pending', 1,
       '{"total_amount":99000,"months":1,"source":"langganan"}'::jsonb
  from public.subscriptions s
  join public.tenants t on t.id = s.tenant_id
  join public.plans p on p.code = 'basic'
 where t.slug = 'billing-rpc';

select bt.expect_error('G14.incomplete_snapshot_rejected', $q$
  select public.verify_manual_payment(
    (select id from public.subscription_payments where provider_reference = 'STG-LEGACY-1'), 'op-stage')
$q$, '22023');
reset role;

-- A paid row without applied_period_end has no recoverable evidence. It must
-- be rejected and block the tenant (fail closed: never invent a period).
update public.subscription_payments set status = 'expired' where provider_reference = 'STG-LEGACY-1';

set role service_role;
select bt.new_pending('billing-rpc', 'STG-PAID-NOEND', 'basic', 1, 99000);
reset role;

update public.subscription_payments
   set status = 'paid', paid_at = '2035-08-29T00:00:00Z'
 where provider_reference = 'STG-PAID-NOEND';

set role service_role;
select bt.expect_error('G14b.paid_without_end_rejected', $q$
  select public.verify_manual_payment(
    (select id from public.subscription_payments where provider_reference = 'STG-PAID-NOEND'), 'op-stage')
$q$, '22023');
select bt.expect_error('G14c.tenant_blocked_until_evidence_fixed', $q$
  select public.verify_manual_payment(
    (select id from public.subscription_payments where provider_reference = 'STG-0001'), 'op-stage')
$q$, '22023');
reset role;

select bt.expect('G14d.no_partial_write', $q$
  select current_period_end::text from public.subscriptions
   where tenant_id = (select id from public.tenants where slug = 'billing-rpc')
$q$, '2035-08-28 10:00:00+00');

select bt.expect('G14e.rejected_row_not_marked', $q$
  select (raw_payload ? 'applied_at')::text from public.subscription_payments
   where provider_reference = 'STG-PAID-NOEND'
$q$, 'false');

-- G15-G16: direct writes are denied at the ACL layer -------------------
set role service_role;
select bt.expect_error('G15.svc_update_payment_denied', $q$
  update public.subscription_payments set amount = 1 where provider_reference = 'STG-0001'
$q$, '42501');
select bt.expect_error('G15.svc_delete_payment_denied', $q$
  delete from public.subscription_payments where provider_reference = 'STG-0001'
$q$, '42501');
select bt.expect_error('G15.svc_update_subscription_denied', $q$
  update public.subscriptions set status = 'active'
$q$, '42501');
select bt.expect_error('G15.svc_insert_subscription_denied', $q$
  insert into public.subscriptions (tenant_id, plan_id, current_period_end)
  select t.id, (select id from public.plans where code = 'basic'), now()
    from public.tenants t where t.slug = 'billing-rpc'
$q$, '42501');
reset role;

select bt.login('00000000-0000-0000-0000-00000000e001');
select bt.expect_error('G16.auth_insert_payment_denied', $q$
  insert into public.subscription_payments
    (tenant_id, subscription_id, plan_id, provider, provider_reference,
     amount, status, period_months)
  select s.tenant_id, s.id, p.id, 'manual', 'STG-AUTH-1', 1, 'pending', 1
    from public.subscriptions s
    join public.tenants t on t.id = s.tenant_id
    join public.plans p on p.code = 'basic'
   where t.slug = 'billing-rpc'
$q$, '42501');
select bt.expect_error('G16.auth_exec_wrapper_denied', $q$
  select public.verify_manual_payment('11111111-1111-1111-1111-111111111111', 'x')
$q$, '42501');

-- G17: RLS still scopes reads to the tenant ----------------------------
select bt.expect('G17.owner_sees_payments', $q$
  select (count(*) > 0)::text from public.subscription_payments
$q$, 'true');
select bt.expect('G17.owner_sees_subscription', $q$
  select (count(*) = 1)::text from public.subscriptions
$q$, 'true');

select bt.login('00000000-0000-0000-0000-00000000e002');
select bt.expect('G17.other_sees_payments', $q$
  select (count(*) = 0)::text from public.subscription_payments
$q$, 'true');
select bt.expect('G17.other_sees_subscription', $q$
  select (count(*) = 0)::text from public.subscriptions
$q$, 'true');

select bt.login(null);
select set_config('request.jwt.claim.sub', '', false);

set role anon;
select bt.expect_error('G16.anon_exec_wrapper_denied', $q$
  select public.verify_manual_payment('11111111-1111-1111-1111-111111111111', 'x')
$q$, '42501');
reset role;

select count(*) as checks, count(*) filter (where status = 'PASS') as passed
  from bt.results \gset
\echo '  billing checks:' :passed '/' :checks 'PASS'
select bt.assert_all();
