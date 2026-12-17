#!/usr/bin/env bash
# Two-session concurrency checks for public.verify_manual_payment.
#
# Needs a database already prepared by scripts/db-test.sh (all migrations plus
# the bt helpers). Each check opens real, independent sessions so the
# subscription row lock is exercised for real.
set -euo pipefail
export PGTZ=UTC

URL="${1:?usage: db-test-concurrency.sh <database-url>}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Unique per run so the script can be re-run against the same database.
SLUG="billing-conc-$$"
REF1="CONC-$$-1"
REF2="CONC-$$-2"
REF3="CONC-$$-3"

psql_db() { psql -qX -v ON_ERROR_STOP=1 "$@" "$URL"; }

record() {
  local gate="$1" status="$2" detail="$3"
  detail="$(printf '%s' "$detail" | sed "s/'/''/g")"
  psql -qX -v ON_ERROR_STOP=1 \
    -c "insert into bt.results values ('$gate','$status','$detail')" "$URL" >/dev/null
}

jsonfield() {
  printf '%s' "$1" | sed -n "s/.*\"$2\": \"\\([^\"]*\\)\".*/\\1/p"
}

# ---------------------------------------------------------------------
# Tenant + deterministic period for the concurrency checks
# ---------------------------------------------------------------------
psql_db >/dev/null <<'SQL'
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
values ('00000000-0000-0000-0000-00000000f001', 'billing-conc@test.id', now(), '{"full_name":"Billing Conc"}')
on conflict (id) do nothing;
SQL

psql_db >/dev/null <<'SQL'
set role service_role;
select public.reserve_owner_credentials(
  '00000000-0000-0000-0000-00000000f001',
  'billing-conc@test.id',
  'billing-conc-owner',
  '123456'
);
reset role;
SQL

psql_db -v slug="$SLUG" >/dev/null <<'SQL'
select bt.login('00000000-0000-0000-0000-00000000f001');
select public.create_tenant('Billing Concurrency', :'slug', 'retail', 'Pusat');
select bt.login(null);
select set_config('request.jwt.claim.sub', '', false);

update public.subscriptions
   set current_period_start = '2035-01-01T10:00:00Z',
       current_period_end   = '2035-01-31T10:00:00Z'
 where tenant_id = (select id from public.tenants where slug = :'slug');
SQL

# ---------------------------------------------------------------------
# P01: two sessions verify THE SAME pending payment.
# A holds the subscription row lock for 3s; B must wait, then report
# already_applied without extending the period a second time.
# ---------------------------------------------------------------------
psql_db -v slug="$SLUG" -v ref1="$REF1" >/dev/null <<'SQL'
set role service_role;
select bt.new_pending(:'slug', :'ref1', 'basic', 1, 99000);
SQL

cat > "$TMP/conc_a1.sql" <<'SQL'
set timezone = 'UTC';
begin;
set local role service_role;
select public.verify_manual_payment(
  (select id from public.subscription_payments where provider_reference = :'ref_main'), 'op-a');
select pg_sleep(3);
commit;
SQL

cat > "$TMP/conc_b1.sql" <<'SQL'
set timezone = 'UTC';
set role service_role;
select public.verify_manual_payment(
  (select id from public.subscription_payments where provider_reference = :'ref_main'), 'op-b');
SQL

psql -qX -tA -v ON_ERROR_STOP=1 -v ref_main="$REF1" -f "$TMP/conc_a1.sql" "$URL" \
  > "$TMP/conc_a1.out" 2>&1 &
A_PID=$!
sleep 1
psql -qX -tA -v ON_ERROR_STOP=1 -v ref_main="$REF1" -f "$TMP/conc_b1.sql" "$URL" \
  > "$TMP/conc_b1.out" 2>&1
wait "$A_PID"

A_OUT="$(tr -d '\r\n' < "$TMP/conc_a1.out")"
B_OUT="$(tr -d '\r\n' < "$TMP/conc_b1.out")"
A_ST="$(jsonfield "$A_OUT" status)"
B_ST="$(jsonfield "$B_OUT" status)"
A_END="$(jsonfield "$A_OUT" final_end)"
B_END="$(jsonfield "$B_OUT" final_end)"

if { [ "$A_ST" = "applied" ] && [ "$B_ST" = "already_applied" ]; } \
   || { [ "$B_ST" = "applied" ] && [ "$A_ST" = "already_applied" ]; }; then
  record "P01.statuses" "PASS" "a=$A_ST b=$B_ST"
else
  record "P01.statuses" "FAIL" "a=$A_ST b=$B_ST out_a=$A_OUT out_b=$B_OUT"
fi

if [ -n "$A_END" ] && [ "$A_END" = "$B_END" ]; then
  record "P01.same_final_end" "PASS" "$A_END"
else
  record "P01.same_final_end" "FAIL" "a=$A_END b=$B_END"
fi

psql_db -v slug="$SLUG" >/dev/null <<'SQL'
insert into bt.results
select 'P01.single_extension',
       case when (select current_period_end from public.subscriptions
                   where tenant_id = (select id from public.tenants where slug = :'slug'))
                 = '2035-02-28T10:00:00Z' then 'PASS' else 'FAIL' end,
       coalesce((select current_period_end::text from public.subscriptions
                  where tenant_id = (select id from public.tenants where slug = :'slug')), 'missing');

insert into bt.results
select 'P01.single_applied_row',
       case when count(*) = 1 then 'PASS' else 'FAIL' end,
       count(*)::text
  from public.subscription_payments
 where tenant_id = (select id from public.tenants where slug = :'slug')
   and provider = 'manual' and status = 'paid' and raw_payload ? 'applied_at';
SQL

# ---------------------------------------------------------------------
# P02: two sessions verify DIFFERENT paid-but-unapplied payments of the
# same tenant. Recovery is max()-based, so the period lands on the larger
# absolute end (2035-04-30) and never accumulates.
# ---------------------------------------------------------------------
psql_db -v slug="$SLUG" -v ref2="$REF2" >/dev/null <<'SQL'
set role service_role;
select bt.new_pending(:'slug', :'ref2', 'basic', 1, 99000);
SQL

psql_db -v ref2="$REF2" >/dev/null <<'SQL'
update public.subscription_payments
   set status = 'paid', paid_at = '2035-02-01T00:00:00Z',
       raw_payload = raw_payload || jsonb_build_object('applied_period_end', '2035-03-31T10:00:00Z')
 where provider_reference = :'ref2';
SQL

psql_db -v slug="$SLUG" -v ref3="$REF3" >/dev/null <<'SQL'
set role service_role;
select bt.new_pending(:'slug', :'ref3', 'basic', 1, 99000);
SQL

psql_db -v ref3="$REF3" >/dev/null <<'SQL'
update public.subscription_payments
   set status = 'paid', paid_at = '2035-02-02T00:00:00Z',
       raw_payload = raw_payload || jsonb_build_object('applied_period_end', '2035-04-30T10:00:00Z')
 where provider_reference = :'ref3';
SQL

cat > "$TMP/conc_a2.sql" <<'SQL'
set timezone = 'UTC';
set role service_role;
select public.verify_manual_payment(
  (select id from public.subscription_payments where provider_reference = :'ref_a'), 'op-a');
SQL

cat > "$TMP/conc_b2.sql" <<'SQL'
set timezone = 'UTC';
set role service_role;
select public.verify_manual_payment(
  (select id from public.subscription_payments where provider_reference = :'ref_b'), 'op-b');
SQL

psql -qX -tA -v ON_ERROR_STOP=1 -v ref_a="$REF2" -f "$TMP/conc_a2.sql" "$URL" \
  > "$TMP/conc_a2.out" 2>&1 &
A_PID=$!
psql -qX -tA -v ON_ERROR_STOP=1 -v ref_b="$REF3" -f "$TMP/conc_b2.sql" "$URL" \
  > "$TMP/conc_b2.out" 2>&1 &
B_PID=$!
wait "$A_PID"
wait "$B_PID"

A2_OUT="$(tr -d '\r\n' < "$TMP/conc_a2.out")"
B2_OUT="$(tr -d '\r\n' < "$TMP/conc_b2.out")"
A2_ST="$(jsonfield "$A2_OUT" status)"
B2_ST="$(jsonfield "$B2_OUT" status)"

if { [ "$A2_ST" = "recovered" ] || [ "$A2_ST" = "already_applied" ]; } \
   && { [ "$B2_ST" = "recovered" ] || [ "$B2_ST" = "already_applied" ]; }; then
  record "P02.statuses" "PASS" "a=$A2_ST b=$B2_ST"
else
  record "P02.statuses" "FAIL" "a=$A2_ST b=$B2_ST out_a=$A2_OUT out_b=$B2_OUT"
fi

psql_db -v slug="$SLUG" >/dev/null <<'SQL'
insert into bt.results
select 'P02.max_end_no_accumulation',
       case when current_period_end = '2035-04-30T10:00:00Z' then 'PASS' else 'FAIL' end,
       current_period_end::text
  from public.subscriptions
 where tenant_id = (select id from public.tenants where slug = :'slug');

insert into bt.results
select 'P02.all_recoveries_applied',
       case when count(*) = 3 then 'PASS' else 'FAIL' end,
       count(*)::text
  from public.subscription_payments
 where tenant_id = (select id from public.tenants where slug = :'slug')
   and provider = 'manual' and status = 'paid' and raw_payload ? 'applied_at';

insert into bt.results
select 'P02.absolute_ends_kept',
       case when string_agg(distinct ((raw_payload ->> 'applied_period_end')::timestamptz)::text, ','
                            order by ((raw_payload ->> 'applied_period_end')::timestamptz)::text)
                 = '2035-02-28 10:00:00+00,2035-03-31 10:00:00+00,2035-04-30 10:00:00+00'
            then 'PASS' else 'FAIL' end,
       string_agg(distinct ((raw_payload ->> 'applied_period_end')::timestamptz)::text, ','
                  order by ((raw_payload ->> 'applied_period_end')::timestamptz)::text)
  from public.subscription_payments
 where tenant_id = (select id from public.tenants where slug = :'slug')
   and provider = 'manual' and status = 'paid';
SQL

psql_db -c "select bt.assert_all()" >/dev/null
echo "  concurrency checks: $(psql_db -tA -c "select count(*) filter (where status = 'PASS') || ' / ' || count(*) || ' PASS' from bt.results where gate like 'P%'")"
