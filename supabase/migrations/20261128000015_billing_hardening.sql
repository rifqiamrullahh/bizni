-- ---------------------------------------------------------------------
-- B3.3 — Transactional billing hardening
--
-- Makes manual transfer verification atomic inside PostgreSQL:
--   * one pending manual payment per tenant (partial unique index),
--   * plans.code immutable + guaranteed unique,
--   * the only write path is public.verify_manual_payment(...),
--   * subscription row is locked first, then the tenant's paid payments,
--   * recovery uses max(), so it is order-free and idempotent.
--
-- Run this file only after 20261128000014_billing_evidence_helpers.sql.
-- Applying it revokes the old CLI's direct table writes, so release the new
-- scripts/billing.mjs (which calls public.verify_manual_payment) at the same
-- time.
-- ---------------------------------------------------------------------

-- A stuck writer must not block the migration forever.
set lock_timeout = '15s';

-- Quiescence barrier: blocks INSERT/UPDATE/DELETE while allowing SELECT.
-- Lock order matches the RPC (subscriptions -> payments -> plans).
-- The DO block makes the barrier legal in autocommit runners (LOCK TABLE is
-- otherwise rejected outside a transaction block). Under a transactional
-- runner (Supabase CLI) the locks are held until COMMIT; under an autocommit
-- runner they only protect this statement, so apply during a maintenance
-- window. CREATE UNIQUE INDEX below still blocks writes and fails safely if a
-- duplicate races in.
do $$
begin
  lock table public.subscriptions in share row exclusive mode;
  lock table public.subscription_payments in share row exclusive mode;
  lock table public.plans in share row exclusive mode;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. Duplicate pending manual requests (non-destructive cleanup)
-- ---------------------------------------------------------------------
do $$
declare
  v integer;
begin
  select coalesce(sum(c - 1), 0) into v
    from (
      select tenant_id, count(*) as c
        from public.subscription_payments
       where provider = 'manual' and status = 'pending'
       group by tenant_id
      having count(*) > 1
    ) d;
  raise notice 'duplicate pending rows to supersede: %', v;
end;
$$;

-- Keep the newest request per tenant: that is the code the API and the
-- Langganan page currently show (both read the newest pending row). The older
-- duplicates become `expired` and keep their provenance in raw_payload, so no
-- history is deleted.
with ranked as (
  select p.id,
         first_value(p.id) over (
           partition by p.tenant_id
           order by p.created_at desc, p.id desc
         ) as keep_id,
         row_number() over (
           partition by p.tenant_id
           order by p.created_at desc, p.id desc
         ) as rn
    from public.subscription_payments p
   where p.provider = 'manual' and p.status = 'pending'
)
update public.subscription_payments p
   set status = 'expired',
       raw_payload = coalesce(p.raw_payload, '{}'::jsonb) || jsonb_build_object(
         'superseded_at', clock_timestamp(),
         'superseded_by', 'migration:20261128000015',
         'superseded_reason', 'duplicate_pending_manual',
         'superseded_keep_id', r.keep_id,
         'status_before', 'pending'
       )
  from ranked r
 where p.id = r.id and r.rn > 1;

do $$
declare
  v integer;
begin
  select count(*) into v
    from (
      select tenant_id
        from public.subscription_payments
       where provider = 'manual' and status = 'pending'
       group by tenant_id
      having count(*) > 1
    ) d;
  if v > 0 then
    raise exception 'duplikat pending tersisa setelah cleanup: %', v using errcode = 'XX000';
  end if;
end;
$$;

do $$
declare
  r text;
begin
  if to_regclass('public.idx_sub_payments_one_pending_manual') is null then
    execute 'create unique index idx_sub_payments_one_pending_manual
               on public.subscription_payments (tenant_id)
               where provider = ''manual'' and status = ''pending''';
  else
    r := app.app_index_pending_ok('idx_sub_payments_one_pending_manual');
    if r is not null then
      raise exception 'index pending tidak memenuhi syarat: %', r using errcode = 'XX000';
    end if;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. plans.code: NOT NULL, unique, immutable
-- ---------------------------------------------------------------------
do $$
declare
  v_null integer;
  v_dup integer;
  v_notnull boolean;
  r text;
  has_conf boolean;
  named boolean;
begin
  select a.attnotnull into v_notnull
    from pg_attribute a
   where a.attrelid = to_regclass('public.plans')
     and a.attname = 'code' and not a.attisdropped;

  if not coalesce(v_notnull, false) then
    select count(*) into v_null from public.plans where code is null;
    if v_null > 0 then
      raise exception 'plans.code NULL pada % baris', v_null using errcode = 'XX000';
    end if;
    execute 'alter table public.plans alter column code set not null';
  end if;

  select count(*) into v_dup
    from (select code from public.plans group by code having count(*) > 1) d;
  if v_dup > 0 then
    raise exception 'plans.code duplikat pada % nilai', v_dup using errcode = 'XX000';
  end if;

  has_conf := app.app_unique_single_col_ok(to_regclass('public.plans'), 'code');
  named := to_regclass('public.idx_plans_code_unique') is not null;

  if named then
    r := app.app_index_plan_code_ok('idx_plans_code_unique');
    if r is not null then
      if has_conf then
        -- Another conforming unique index already enforces the constraint.
        raise notice 'idx_plans_code_unique tidak konform (%), unique index lain sudah ada', r;
      else
        raise exception 'idx_plans_code_unique ada tetapi tidak konform: %', r using errcode = 'XX000';
      end if;
    end if;
  elsif not has_conf then
    execute 'create unique index idx_plans_code_unique on public.plans (code)';
  end if;
end;
$$;

create or replace function app.app_enforce_plan_code_immutable()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if old.code is distinct from new.code then
    raise exception 'plans.code immutable: % -> %', old.code, new.code using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_plans_code_immutable on public.plans;
create trigger trg_plans_code_immutable
  before update on public.plans
  for each row execute function app.app_enforce_plan_code_immutable();

-- ---------------------------------------------------------------------
-- 3. Payment INSERT guard: new rows are always pending and unsigned
-- ---------------------------------------------------------------------
create or replace function app.app_guard_payment_insert()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.status is distinct from 'pending' then
    raise exception 'Pembayaran baru harus pending (diminta %)',
      coalesce(new.status, 'NULL') using errcode = 'P0001';
  end if;
  if new.paid_at is not null then
    raise exception 'Pembayaran baru tidak boleh punya paid_at' using errcode = 'P0001';
  end if;
  if new.raw_payload is not null
     and (new.raw_payload ? 'applied_at' or new.raw_payload ? 'applied_period_end') then
    raise exception 'Pembayaran baru tidak boleh membawa penanda applied' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_payment_insert_guard on public.subscription_payments;
create trigger trg_payment_insert_guard
  before insert on public.subscription_payments
  for each row execute function app.app_guard_payment_insert();

-- ---------------------------------------------------------------------
-- 4. Calendar-month helpers (UTC, day clamping)
-- ---------------------------------------------------------------------
create or replace function app.app_add_months_utc(p_base timestamptz, p_months integer)
returns timestamptz
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
declare
  v timestamp;
  y integer;
  m integer;
  d integer;
  last_day integer;
begin
  if p_base is null then
    raise exception 'p_base null' using errcode = '22023';
  end if;
  if p_months is null or p_months < 1 or p_months > 12 then
    raise exception 'bulan 1..12' using errcode = '22023';
  end if;
  v := p_base at time zone 'UTC';
  y := extract(year from v)::integer;
  m := extract(month from v)::integer + p_months;
  d := extract(day from v)::integer;
  y := y + ((m - 1) / 12);
  m := ((m - 1) % 12) + 1;
  last_day := extract(day from (make_date(y, m, 1) + interval '1 month' - interval '1 day'))::integer;
  return make_timestamp(
    y, m, least(d, last_day),
    extract(hour from v)::integer,
    extract(minute from v)::integer,
    extract(second from v)::double precision
  ) at time zone 'UTC';
end;
$$;

create or replace function app.app_next_period_end(p_current_end timestamptz, p_months integer, p_now timestamptz)
returns timestamptz
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_months is null or p_months < 1 or p_months > 12 then
    raise exception 'bulan 1..12' using errcode = '22023';
  end if;
  if p_now is null then
    raise exception 'p_now null' using errcode = '22023';
  end if;
  return app.app_add_months_utc(greatest(coalesce(p_current_end, p_now), p_now), p_months);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. The only write path: app.verify_manual_payment
--
-- Serialisation: the subscription row is locked first (one row per tenant),
-- then every paid manual payment of that tenant. Period application is
-- max()-based, so it does not depend on paid_at ordering. `paid_at,
-- created_at, id` is used only for deterministic processing/reporting.
-- ---------------------------------------------------------------------
create or replace function app.verify_manual_payment(
  p_payment_id uuid,
  p_operator text,
  p_force boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_now     timestamptz;
  v_tenant  uuid;
  v_sub     public.subscriptions%rowtype;
  v_pay     public.subscription_payments%rowtype;
  v_row     record;
  v_planr   public.plans%rowtype;
  v_f       jsonb;
  v_miss    integer;
  v_bad     text;
  v_end     timestamptz;
  v_at      timestamptz;
  v_before  timestamptz;
  v_run     timestamptz;
  v_final   timestamptz;
  v_target  timestamptz;
  v_ident   integer := 0;
  v_ids     uuid[] := array[]::uuid[];
  v_ends    timestamptz[] := array[]::timestamptz[];
  v_rec     integer := 0;
  v_left    integer := 0;
  v_forced  boolean := false;
  v_proc    boolean := false;
  v_done    boolean := false;
  v_amount  bigint;
  v_price   bigint;
  v_months  integer;
  v_plan_id uuid;
  v_raw     jsonb;
  v_nraw    jsonb;
  v_i       integer;
begin
  if p_payment_id is null then
    raise exception 'p_payment_id wajib' using errcode = '22023';
  end if;
  if p_operator is null or btrim(p_operator) = '' then
    raise exception 'p_operator wajib' using errcode = '22023';
  end if;
  if p_force is null then
    raise exception 'p_force wajib' using errcode = '22023';
  end if;

  select p.tenant_id into v_tenant
    from public.subscription_payments p
   where p.id = p_payment_id;
  if v_tenant is null then
    raise exception 'Pembayaran % tidak ditemukan', p_payment_id using errcode = '22023';
  end if;

  -- Serialise per tenant: subscription first.
  select s.* into v_sub
    from public.subscriptions s
   where s.tenant_id = v_tenant
   for update;
  if not found then
    raise exception 'Langganan tenant % tidak ada', v_tenant using errcode = '22023';
  end if;

  select p.* into v_pay
    from public.subscription_payments p
   where p.id = p_payment_id and p.tenant_id = v_tenant and p.provider = 'manual'
   for update;
  if not found then
    raise exception 'Pembayaran manual % tidak ditemukan', p_payment_id using errcode = '22023';
  end if;
  if v_pay.subscription_id is distinct from v_sub.id then
    raise exception 'Pembayaran % bukan milik subscription tenant ini',
      v_pay.provider_reference using errcode = '22023';
  end if;
  if v_pay.status is null or v_pay.status not in ('pending', 'paid') then
    raise exception 'Status % tidak dapat diverifikasi',
      coalesce(v_pay.status, 'NULL') using errcode = '22023';
  end if;

  v_now := clock_timestamp();
  v_before := v_sub.current_period_end;
  v_run := v_before;

  -- Walk every paid manual payment of this tenant. Applied rows contribute
  -- their absolute marker; recoverable rows are re-validated and applied.
  for v_row in
    select p.*
      from public.subscription_payments p
     where p.tenant_id = v_tenant and p.provider = 'manual' and p.status = 'paid'
     order by p.paid_at asc, p.created_at asc, p.id asc
     for update
  loop
    if v_row.paid_at is null then
      raise exception 'Pembayaran % paid tanpa paid_at',
        v_row.provider_reference using errcode = '22023';
    end if;

    v_f := app.app_payment_fields(v_row.raw_payload);
    if (v_f ->> 'is_object') is distinct from 'true' then
      raise exception 'Pembayaran % tanpa raw_payload object',
        v_row.provider_reference using errcode = '22023';
    end if;
    if (v_f ->> 'end_state') = 'absent' then
      raise exception 'Pembayaran % tanpa applied_period_end',
        v_row.provider_reference using errcode = '22023';
    end if;
    if (v_f ->> 'end_state') = 'invalid' then
      raise exception 'applied_period_end pembayaran % tidak valid',
        v_row.provider_reference using errcode = '22023';
    end if;
    if (v_f ->> 'at_state') = 'invalid' then
      raise exception 'applied_at pembayaran % tidak valid',
        v_row.provider_reference using errcode = '22023';
    end if;

    v_end := (v_f ->> 'end_ts')::timestamptz;
    v_at  := (v_f ->> 'at_ts')::timestamptz;

    if v_end <= v_row.paid_at then
      raise exception 'Kontradiksi: end % <= paid_at % (pembayaran %)',
        v_end, v_row.paid_at, v_row.provider_reference using errcode = '22023';
    end if;

    select pl.* into v_planr from public.plans pl where pl.id = v_row.plan_id;
    if not found then
      raise exception 'Plan pembayaran % tidak ditemukan',
        v_row.provider_reference using errcode = '22023';
    end if;

    -- Order-free: both applied and recoverable rows raise the floor.
    v_run := greatest(v_run, v_end);

    if v_at is not null then
      if v_row.id = p_payment_id then
        v_done := true;
      end if;
    else
      v_miss := (v_f ->> 'tier2_missing')::integer;
      v_bad := coalesce(v_f ->> 'tier2_invalid', '');
      if v_bad <> '' then
        raise exception 'Snapshot pembayaran % tidak valid: %',
          v_row.provider_reference, v_bad using errcode = '22023';
      end if;
      if v_miss > 0 then
        raise exception 'Snapshot pembayaran % tidak lengkap (% dari 8)',
          v_row.provider_reference, v_miss using errcode = '22023';
      end if;

      v_amount := case when (v_f ->> 'amount_state') = 'valid' then (v_f ->> 'amount')::bigint end;
      v_price  := case when (v_f ->> 'price_state')  = 'valid' then (v_f ->> 'price')::bigint end;
      v_months := case when (v_f ->> 'months_state') = 'valid' then (v_f ->> 'months')::integer end;
      v_plan_id := case when (v_f ->> 'plan_id_state') = 'valid' then (v_f ->> 'plan_id')::uuid end;

      if v_amount is null or v_price is null or v_months is null or v_plan_id is null then
        raise exception 'Snapshot pembayaran % tidak lengkap',
          v_row.provider_reference using errcode = '22023';
      end if;
      if v_amount <= 0 or v_amount <> v_row.amount then
        raise exception 'total_amount pembayaran % tidak sesuai amount',
          v_row.provider_reference using errcode = '22023';
      end if;
      if v_price <= 0 then
        raise exception 'price_monthly pembayaran % tidak positif',
          v_row.provider_reference using errcode = '22023';
      end if;
      if v_months < 1 or v_months > 12 or v_months <> v_row.period_months then
        raise exception 'months pembayaran % tidak sesuai period_months',
          v_row.provider_reference using errcode = '22023';
      end if;
      if v_amount::numeric <> v_price::numeric * v_months::numeric then
        raise exception 'total_amount pembayaran % bukan price x months',
          v_row.provider_reference using errcode = '22023';
      end if;
      if v_plan_id <> v_row.plan_id then
        raise exception 'plan_id snapshot pembayaran % berbeda dari kolom',
          v_row.provider_reference using errcode = '22023';
      end if;
      if (v_f ->> 'plan_code') is distinct from v_planr.code then
        raise exception 'plan_code pembayaran % tidak sesuai plans.code',
          v_row.provider_reference using errcode = '22023';
      end if;
      if (v_f ->> 'cycle') is distinct from 'monthly' then
        raise exception 'billing_cycle pembayaran % tidak valid',
          v_row.provider_reference using errcode = '22023';
      end if;
      if (v_f ->> 'source') is distinct from 'langganan' then
        raise exception 'source pembayaran % tidak valid',
          v_row.provider_reference using errcode = '22023';
      end if;

      v_ids := v_ids || v_row.id;
      v_ends := v_ends || v_end;
      if v_row.id = p_payment_id then
        v_proc := true;
      end if;
    end if;
  end loop;

  -- Reactivation of suspended/canceled tenants always requires --force.
  if (coalesce(array_length(v_ids, 1), 0) > 0 or v_pay.status = 'pending')
     and v_sub.status in ('suspended', 'canceled') then
    if p_force is not true then
      raise exception 'Tenant berstatus %; ulangi dengan p_force = true',
        v_sub.status using errcode = 'P0004';
    end if;
    v_forced := true;
  end if;

  v_final := v_run;

  if coalesce(array_length(v_ids, 1), 0) > 0 and (v_final > v_before or v_forced) then
    update public.subscriptions s
       set current_period_end = v_final,
           status = case when v_forced then 'active'::public.subscription_status else s.status end,
           cancel_at = case when v_forced then null else s.cancel_at end
     where s.tenant_id = v_tenant;
  end if;

  v_rec := coalesce(array_length(v_ids, 1), 0);
  for v_i in 1..v_rec loop
    select p.raw_payload into v_raw
      from public.subscription_payments p
     where p.id = v_ids[v_i];
    v_nraw := coalesce(v_raw, '{}'::jsonb) || jsonb_build_object(
      'applied_at', v_now,
      'recovered_at', v_now,
      'recovered_by', p_operator,
      'recovered_status', 'recovered',
      'recovered_prior_subscription_end', v_before
    );
    if v_ends[v_i] < v_before then
      v_nraw := v_nraw || jsonb_build_object('recovered_below_current_period_end', true);
    end if;
    if v_forced then
      v_nraw := v_nraw || jsonb_build_object(
        'force_reactivated', true,
        'force_reactivated_at', v_now,
        'force_by', p_operator
      );
    end if;
    update public.subscription_payments p
       set raw_payload = v_nraw
     where p.id = v_ids[v_i];
  end loop;

  select count(*) into v_left
    from public.subscription_payments p
   where p.tenant_id = v_tenant and p.provider = 'manual' and p.status = 'paid'
     and not app.app_is_payment_applied(p.raw_payload);
  if v_left > 0 then
    raise exception 'Anomali: % pembayaran paid belum applied', v_left using errcode = '40001';
  end if;

  select coalesce(sum(c - 1), 0) into v_ident
    from (
      select (app.app_payment_fields(raw_payload) ->> 'end_ts') as e, count(*) as c
        from public.subscription_payments
       where tenant_id = v_tenant and provider = 'manual' and status = 'paid'
         and app.app_payment_fields(raw_payload) ->> 'end_state' = 'valid'
       group by 1
      having count(*) > 1
    ) d;

  if v_proc then
    return jsonb_build_object(
      'status', 'recovered',
      'provider_reference', v_pay.provider_reference,
      'final_end', v_final,
      'forced', v_forced,
      'recovered_payment_count', v_rec,
      'has_pending_prior_recoveries', false,
      'identical_applied_end_pairs', v_ident
    );
  end if;

  if v_done then
    return jsonb_build_object(
      'status', 'already_applied',
      'provider_reference', v_pay.provider_reference,
      'final_end', v_final,
      'forced', v_forced,
      'recovered_payment_count', v_rec,
      'has_pending_prior_recoveries', false,
      'identical_applied_end_pairs', v_ident
    );
  end if;

  if v_pay.status = 'pending' then
    v_f := app.app_payment_fields(v_pay.raw_payload);
    if (v_f ->> 'is_object') is distinct from 'true' then
      raise exception 'Pembayaran pending % tanpa object',
        v_pay.provider_reference using errcode = '22023';
    end if;
    if (v_f ->> 'at_state') <> 'absent' or (v_f ->> 'end_state') <> 'absent' then
      raise exception 'Pembayaran pending % sudah punya penanda applied',
        v_pay.provider_reference using errcode = '22023';
    end if;
    if (v_f ->> 'tier2_missing')::integer > 0 or coalesce(v_f ->> 'tier2_invalid', '') <> '' then
      raise exception 'Snapshot pembayaran pending % tidak lengkap/invalid',
        v_pay.provider_reference using errcode = '22023';
    end if;

    select pl.* into v_planr from public.plans pl where pl.id = v_pay.plan_id;
    if not found then
      raise exception 'Plan pembayaran % tidak ditemukan',
        v_pay.provider_reference using errcode = '22023';
    end if;
    if v_pay.period_months is null or v_pay.period_months < 1 or v_pay.period_months > 12 then
      raise exception 'period_months pembayaran % tidak valid',
        v_pay.provider_reference using errcode = '22023';
    end if;

    v_amount := case when (v_f ->> 'amount_state') = 'valid' then (v_f ->> 'amount')::bigint end;
    v_price  := case when (v_f ->> 'price_state')  = 'valid' then (v_f ->> 'price')::bigint end;
    v_months := case when (v_f ->> 'months_state') = 'valid' then (v_f ->> 'months')::integer end;
    v_plan_id := case when (v_f ->> 'plan_id_state') = 'valid' then (v_f ->> 'plan_id')::uuid end;

    if v_amount is null or v_price is null or v_months is null or v_plan_id is null then
      raise exception 'Snapshot pembayaran % tidak lengkap',
        v_pay.provider_reference using errcode = '22023';
    end if;
    if v_amount <= 0 or v_price <= 0 or v_months < 1 or v_months > 12
       or v_amount::numeric <> v_price::numeric * v_months::numeric
       or v_amount <> v_pay.amount
       or v_months <> v_pay.period_months
       or v_plan_id is distinct from v_pay.plan_id
       or (v_f ->> 'plan_code') is distinct from v_planr.code
       or (v_f ->> 'cycle') is distinct from 'monthly'
       or (v_f ->> 'source') is distinct from 'langganan' then
      raise exception 'Snapshot pembayaran pending % tidak konsisten',
        v_pay.provider_reference using errcode = '22023';
    end if;

    v_target := app.app_next_period_end(v_final, v_pay.period_months, v_now);

    update public.subscriptions s
       set plan_id = v_pay.plan_id,
           status = 'active'::public.subscription_status,
           billing_cycle = 'monthly',
           current_period_start = case when v_final < v_now then v_now else s.current_period_start end,
           current_period_end = v_target,
           cancel_at = null
     where s.tenant_id = v_tenant;

    v_nraw := coalesce(v_pay.raw_payload, '{}'::jsonb) || jsonb_build_object(
      'verified_at', v_now,
      'verified_by', p_operator,
      'previous_period_end', v_final,
      'applied_period_end', v_target,
      'applied_at', v_now
    );
    if v_forced then
      v_nraw := v_nraw || jsonb_build_object(
        'force_reactivated', true,
        'force_reactivated_at', v_now,
        'force_by', p_operator
      );
    end if;

    update public.subscription_payments p
       set status = 'paid',
           paid_at = coalesce(p.paid_at, v_now),
           raw_payload = v_nraw
     where p.id = v_pay.id;

    return jsonb_build_object(
      'status', 'applied',
      'provider_reference', v_pay.provider_reference,
      'final_end', v_target,
      'forced', v_forced,
      'recovered_payment_count', v_rec,
      'has_pending_prior_recoveries', false,
      'identical_applied_end_pairs', v_ident
    );
  end if;

  raise exception 'Kondisi pembayaran % tidak dikenal',
    v_pay.provider_reference using errcode = '22023';
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Public wrapper — the only entry point exposed to PostgREST
-- ---------------------------------------------------------------------
create or replace function public.verify_manual_payment(
  p_payment_id uuid,
  p_operator text,
  p_force boolean default false
)
returns jsonb
language sql
security definer
set search_path = pg_catalog, pg_temp
as $$
  select app.verify_manual_payment(p_payment_id, p_operator, p_force);
$$;

-- ---------------------------------------------------------------------
-- 7. ACL: billing helpers stay private, writes go through the RPC only
-- ---------------------------------------------------------------------
revoke usage on schema app from public, anon;
grant usage on schema app to authenticated, service_role;

revoke all on function app.app_enforce_plan_code_immutable() from public, anon, authenticated, service_role;
revoke all on function app.app_guard_payment_insert() from public, anon, authenticated, service_role;
revoke all on function app.app_add_months_utc(timestamptz, integer) from public, anon, authenticated, service_role;
revoke all on function app.app_next_period_end(timestamptz, integer, timestamptz) from public, anon, authenticated, service_role;
revoke all on function app.verify_manual_payment(uuid, text, boolean) from public, anon, authenticated, service_role;

revoke all on function public.verify_manual_payment(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.verify_manual_payment(uuid, text, boolean) to service_role;

-- Payment rows are created by the server (service_role, pending only) and
-- mutated exclusively by the SECURITY DEFINER RPC. Nothing else, including
-- TRUNCATE/REFERENCES/TRIGGER, is granted to API roles.
revoke all on public.subscription_payments from public, anon, authenticated, service_role;
grant select on public.subscription_payments to authenticated;
grant select, insert on public.subscription_payments to service_role;

-- Subscription rows are mutated only by definer functions/RPC.
revoke all on public.subscriptions from public, anon, authenticated, service_role;
grant select on public.subscriptions to authenticated, service_role;

reset lock_timeout;
