-- Shared helpers for the billing DB tests.
-- Applied by scripts/db-test.sh AFTER migrations (the helpers insert into
-- public tables), in both the normal database and the upgrade database.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create schema if not exists bt;

create table if not exists bt.results (
  gate   text not null,
  status text not null,
  detail text
);
truncate bt.results;

-- Records PASS/FAIL and keeps going, so one run reports every broken check.
create or replace function bt.expect(p_gate text, p_sql text, p_want text) returns void
language plpgsql as $$
declare v text;
begin
  begin
    execute p_sql into v;
    if v is not distinct from p_want then
      insert into bt.results values (p_gate, 'PASS', v);
    else
      insert into bt.results values (p_gate, 'FAIL', format('got %L want %L', v, p_want));
    end if;
  exception when others then
    insert into bt.results values (p_gate, 'FAIL', 'error ' || sqlstate || ': ' || sqlerrm);
  end;
end $$;

create or replace function bt.expect_true(p_gate text, p_sql text) returns void
language plpgsql as $$
declare b boolean;
begin
  begin
    execute p_sql into b;
    if b is true then
      insert into bt.results values (p_gate, 'PASS', 'true');
    else
      insert into bt.results values (p_gate, 'FAIL', format('got %L', b));
    end if;
  exception when others then
    insert into bt.results values (p_gate, 'FAIL', 'error ' || sqlstate || ': ' || sqlerrm);
  end;
end $$;

-- P0004 is ASSERT_FAILURE, which PL/pgSQL deliberately excludes from
-- WHEN OTHERS. It is this project's "subscription inactive" convention
-- (0011 + http.ts), so catch it explicitly.
create or replace function bt.expect_error(p_gate text, p_sql text, p_state text) returns void
language plpgsql as $$
declare v_msg text;
begin
  begin
    execute p_sql;
    insert into bt.results values (p_gate, 'FAIL', 'expected ' || p_state || ' but statement succeeded');
  exception
    when sqlstate 'P0004' then
      v_msg := 'P0004: ' || sqlerrm;
      if p_state = 'P0004' then
        insert into bt.results values (p_gate, 'PASS', v_msg);
      else
        insert into bt.results values (p_gate, 'FAIL', 'got ' || v_msg || ' want ' || p_state);
      end if;
    when others then
      if sqlstate = p_state then
        insert into bt.results values (p_gate, 'PASS', sqlstate || ': ' || sqlerrm);
      else
        insert into bt.results values (p_gate, 'FAIL', 'got ' || sqlstate || ' want ' || p_state || ': ' || sqlerrm);
      end if;
  end;
end $$;

create or replace function bt.login(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false);
  if p_uid is null then
    execute 'reset role';
  else
    execute 'set role authenticated';
  end if;
end $$;

-- Inserts a billing request exactly like the API does (service_role, pending,
-- full 8-field provenance snapshot).
create or replace function bt.new_pending(
  p_slug text, p_ref text, p_plan text, p_months integer, p_amount bigint
) returns void
language sql as $$
  insert into public.subscription_payments
    (tenant_id, subscription_id, plan_id, provider, provider_reference,
     amount, status, period_months, raw_payload)
  select s.tenant_id, s.id, p.id, 'manual', p_ref, p_amount, 'pending', p_months,
         jsonb_build_object(
           'source', 'langganan',
           'requested_by', '00000000-0000-0000-0000-00000000c001',
           'plan_id', p.id::text,
           'plan_code', p.code,
           'price_monthly', p.price_monthly,
           'total_amount', p_amount,
           'months', p_months,
           'billing_cycle', 'monthly')
    from public.tenants t
    join public.subscriptions s on s.tenant_id = t.id
    join public.plans p on p.code = p_plan
   where t.slug = p_slug;
$$;

-- Fails the whole test file if any recorded check is not PASS.
create or replace function bt.assert_all() returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_n integer;
  v_d text;
begin
  select count(*), string_agg(gate || ': ' || coalesce(detail, ''), '; ' order by gate)
    into v_n, v_d
    from bt.results
   where status <> 'PASS';
  if v_n > 0 then
    raise exception 'billing db tests: % check(s) failed: %', v_n, v_d;
  end if;
end $$;

grant usage on schema bt to anon, authenticated, service_role;
grant select, insert on bt.results to anon, authenticated, service_role;
grant execute on all functions in schema bt to anon, authenticated, service_role;
