-- Seeds the legacy duplicate-pending state that migration 0015 cleans up.
-- Applied by scripts/db-test.sh only to the dedicated upgrade database,
-- AFTER 0001..0014 and BEFORE 0015.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
set timezone = 'UTC';

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values ('00000000-0000-0000-0000-00000000d001', 'dupes@test.id', now(), '{"full_name":"Dupes"}');

insert into public.tenants (name, slug, owner_id)
select 'Dupes Tenant', 'dupes-tenant', id from auth.users where email = 'dupes@test.id';

insert into public.subscriptions (tenant_id, plan_id, current_period_end)
select t.id, p.id, now() + interval '10 days'
  from public.tenants t, public.plans p
 where t.slug = 'dupes-tenant' and p.code = 'basic';

insert into public.subscription_payments
  (tenant_id, subscription_id, plan_id, provider, provider_reference,
   amount, status, period_months, raw_payload, created_at)
select s.tenant_id, s.id, s.plan_id, 'manual', 'DUP-OLD', 99000, 'pending', 1,
       '{"note":"old"}'::jsonb, now() - interval '2 days'
  from public.subscriptions s join public.tenants t on t.id = s.tenant_id
 where t.slug = 'dupes-tenant';

insert into public.subscription_payments
  (tenant_id, subscription_id, plan_id, provider, provider_reference,
   amount, status, period_months, raw_payload, created_at)
select s.tenant_id, s.id, s.plan_id, 'manual', 'DUP-NEW', 99000, 'pending', 1,
       null, now() - interval '1 hour'
  from public.subscriptions s join public.tenants t on t.id = s.tenant_id
 where t.slug = 'dupes-tenant';
