-- Verifies migration 0015 cleans up legacy duplicate pending manual requests
-- without deleting history. Runs only in the upgrade database created by
-- scripts/db-test.sh (0001..0014 + seed + 0015), never in the normal run.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
set timezone = 'UTC';

truncate bt.results;

select bt.expect('D01.one_pending_left', $q$
  select count(*)::text from public.subscription_payments
   where provider = 'manual' and status = 'pending'
$q$, '1');

select bt.expect('D02.newest_kept', $q$
  select provider_reference from public.subscription_payments
   where provider = 'manual' and status = 'pending'
$q$, 'DUP-NEW');

select bt.expect('D03.old_expired_with_provenance', $q$
  select p.status || '|' || (p.raw_payload ->> 'status_before') || '|' ||
         (p.raw_payload ->> 'superseded_by') || '|' ||
         (p.raw_payload ->> 'superseded_reason') || '|' ||
         (p.raw_payload ->> 'superseded_keep_id' = n.id::text)::text
    from public.subscription_payments p
    cross join public.subscription_payments n
   where p.provider_reference = 'DUP-OLD' and n.provider_reference = 'DUP-NEW'
$q$, 'expired|pending|migration:20261128000015|duplicate_pending_manual|true');

select bt.expect('D04.old_payload_preserved', $q$
  select raw_payload ->> 'note' from public.subscription_payments
   where provider_reference = 'DUP-OLD'
$q$, 'old');

select bt.expect('D05.no_history_deleted', $q$
  select count(*)::text from public.subscription_payments
   where provider_reference in ('DUP-OLD', 'DUP-NEW')
$q$, '2');

select bt.expect_true('D06.index_valid_after_cleanup', $q$
  select i.indisvalid and i.indisready
  from pg_index i join pg_class c on c.oid = i.indexrelid
  where c.relname = 'idx_sub_payments_one_pending_manual'
$q$);

select bt.expect_error('D07.duplicate_still_blocked', $q$
  insert into public.subscription_payments
    (tenant_id, subscription_id, plan_id, provider, provider_reference,
     amount, status, period_months)
  select tenant_id, id, plan_id, 'manual', 'DUP-THIRD', 99000, 'pending', 1
    from public.subscriptions
   where tenant_id = (select id from public.tenants where slug = 'dupes-tenant')
$q$, '23505');

select count(*) as checks, count(*) filter (where status = 'PASS') as passed
  from bt.results \gset
\echo '  duplicate cleanup checks:' :passed '/' :checks 'PASS'
select bt.assert_all();
