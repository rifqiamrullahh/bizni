-- ---------------------------------------------------------------------
-- B3.3 — Billing evidence helpers
--
-- Pure parsing / catalog-inspection helpers used by the billing preflight
-- and by `public.verify_manual_payment`. Nothing here writes data.
--
-- These functions must never be callable from the API: every one is
-- revoked from PUBLIC/anon/authenticated/service_role at the end of the
-- file, and default privileges in schema `app` are tightened first so
-- functions created by later migrations inherit the same rule.
-- ---------------------------------------------------------------------

alter default privileges in schema app revoke execute on functions from public;
alter default privileges in schema app revoke execute on functions from anon;
alter default privileges in schema app revoke execute on functions from authenticated;
alter default privileges in schema app revoke execute on functions from service_role;

-- Normalises one raw_payload field to text.
-- Absent key, JSON null, empty/whitespace, "null" and "undefined" -> NULL.
-- Numbers/booleans/objects/arrays are stringified and then validated by the
-- caller, which normally makes them invalid.
create or replace function app.app_norm_text(p_raw jsonb, p_key text)
returns text
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v text;
begin
  if p_raw is null or jsonb_typeof(p_raw) <> 'object' then
    return null;
  end if;
  if not (p_raw ? p_key) then
    return null;
  end if;
  if jsonb_typeof(p_raw -> p_key) = 'null' then
    return null;
  end if;
  v := btrim((p_raw -> p_key) #>> '{}');
  if v = '' or lower(v) in ('null', 'undefined') then
    return null;
  end if;
  return v;
end;
$$;

-- Strict ISO-8601 timestamp with an explicit offset or Z.
-- Anything else (date only, local time, garbage) returns NULL.
create or replace function app.app_try_strict_ts(p_val text)
returns timestamptz
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_val is null then
    return null;
  end if;
  if p_val !~* '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}(:?[0-9]{2})?)$' then
    return null;
  end if;
  begin
    return p_val::timestamptz;
  exception when others then
    return null;
  end;
end;
$$;

create or replace function app.app_try_bigint(p_val text)
returns bigint
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_val is null or p_val !~ '^[0-9]{1,18}$' then
    return null;
  end if;
  return p_val::bigint;
end;
$$;

create or replace function app.app_try_int(p_val text)
returns integer
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_val is null or p_val !~ '^[0-9]{1,6}$' then
    return null;
  end if;
  return p_val::integer;
end;
$$;

create or replace function app.app_try_uuid(p_val text)
returns uuid
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
begin
  if p_val is null
     or p_val !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return null;
  end if;
  return p_val::uuid;
end;
$$;

-- Single source of truth for reading `subscription_payments.raw_payload`.
--
-- Every field has an explicit state:
--   absent  -> key missing, JSON null, "" / whitespace, "null", "undefined"
--   invalid -> present but unparseable (wrong format, wrong JSON type)
--   valid   -> parsed value below may be used
--
-- Consumers must check the corresponding `*_state` before using a value.
create or replace function app.app_payment_fields(p_raw jsonb)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  t_at   text; t_end  text; t_amt  text; t_pr   text; t_mo  text;
  t_pl   text; t_rq   text; t_code text; t_cyc  text; t_src text;
  ts_at  timestamptz; ts_end timestamptz;
  n_amt  bigint; n_pr bigint; n_mo integer; u_pl uuid; u_rq uuid;
  s_at   text; s_end text; s_amt text; s_pr text; s_mo text; s_pl text; s_rq text;
  miss   integer := 0;
  bad    text[] := array[]::text[];
begin
  if p_raw is null or jsonb_typeof(p_raw) <> 'object' then
    return jsonb_build_object(
      'is_object', false,
      'at_state', 'absent', 'at_ts', null,
      'end_state', 'absent', 'end_ts', null,
      'amount_state', 'absent', 'amount', null,
      'price_state', 'absent', 'price', null,
      'months_state', 'absent', 'months', null,
      'plan_id_state', 'absent', 'plan_id', null,
      'req_by_state', 'absent', 'req_by', null,
      'plan_code', null, 'cycle', null, 'source', null,
      'tier2_missing', 8, 'tier2_invalid', 'raw_payload'
    );
  end if;

  t_at   := app.app_norm_text(p_raw, 'applied_at');
  t_end  := app.app_norm_text(p_raw, 'applied_period_end');
  t_amt  := app.app_norm_text(p_raw, 'total_amount');
  t_pr   := app.app_norm_text(p_raw, 'price_monthly');
  t_mo   := app.app_norm_text(p_raw, 'months');
  t_pl   := app.app_norm_text(p_raw, 'plan_id');
  t_rq   := app.app_norm_text(p_raw, 'requested_by');
  t_code := app.app_norm_text(p_raw, 'plan_code');
  t_cyc  := app.app_norm_text(p_raw, 'billing_cycle');
  t_src  := app.app_norm_text(p_raw, 'source');

  ts_at  := app.app_try_strict_ts(t_at);
  ts_end := app.app_try_strict_ts(t_end);
  n_amt  := app.app_try_bigint(t_amt);
  n_pr   := app.app_try_bigint(t_pr);
  n_mo   := app.app_try_int(t_mo);
  u_pl   := app.app_try_uuid(t_pl);
  u_rq   := app.app_try_uuid(t_rq);

  s_at  := case when t_at  is null then 'absent' when ts_at is null then 'invalid' else 'valid' end;
  s_end := case when t_end is null then 'absent' when ts_end is null then 'invalid' else 'valid' end;
  s_amt := case when t_amt is null then 'absent' when n_amt is null then 'invalid' else 'valid' end;
  s_pr  := case when t_pr  is null then 'absent' when n_pr  is null then 'invalid' else 'valid' end;
  s_mo  := case when t_mo  is null then 'absent' when n_mo  is null then 'invalid' else 'valid' end;
  s_pl  := case when t_pl  is null then 'absent' when u_pl  is null then 'invalid' else 'valid' end;
  s_rq  := case when t_rq  is null then 'absent' when u_rq  is null then 'invalid' else 'valid' end;

  if s_amt = 'absent' then miss := miss + 1; elsif s_amt = 'invalid' then bad := bad || 'total_amount'; end if;
  if s_pr  = 'absent' then miss := miss + 1; elsif s_pr  = 'invalid' then bad := bad || 'price_monthly'; end if;
  if s_mo  = 'absent' then miss := miss + 1; elsif s_mo  = 'invalid' then bad := bad || 'months'; end if;
  if s_pl  = 'absent' then miss := miss + 1; elsif s_pl  = 'invalid' then bad := bad || 'plan_id'; end if;
  if s_rq  = 'absent' then miss := miss + 1; elsif s_rq  = 'invalid' then bad := bad || 'requested_by'; end if;
  if t_code is null then miss := miss + 1; end if;
  if t_cyc is null then miss := miss + 1; elsif t_cyc <> 'monthly' then bad := bad || 'billing_cycle'; end if;
  if t_src is null then miss := miss + 1; elsif t_src <> 'langganan' then bad := bad || 'source'; end if;

  return jsonb_build_object(
    'is_object', true,
    'at_state', s_at, 'at_ts', ts_at,
    'end_state', s_end, 'end_ts', ts_end,
    'amount_state', s_amt, 'amount', n_amt,
    'price_state', s_pr, 'price', n_pr,
    'months_state', s_mo, 'months', n_mo,
    'plan_id_state', s_pl, 'plan_id', u_pl,
    'req_by_state', s_rq, 'req_by', u_rq,
    'plan_code', t_code, 'cycle', t_cyc, 'source', t_src,
    'tier2_missing', miss, 'tier2_invalid', array_to_string(bad, ',')
  );
end;
$$;

-- A paid row counts as applied only when both markers exist and are valid.
create or replace function app.app_is_payment_applied(p_raw jsonb)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select coalesce(f ->> 'end_state' = 'valid' and f ->> 'at_state' = 'valid', false)
  from (select app.app_payment_fields(p_raw) as f) s;
$$;

-- True when the table has a usable single-column UNIQUE btree index on p_col
-- with the default operator class and the column's collation.
create or replace function app.app_unique_single_col_ok(p_table regclass, p_col text)
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select exists (
    select 1
    from pg_index i
    join pg_class c on c.oid = i.indexrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = i.indrelid and a.attname = p_col and not a.attisdropped
    where i.indrelid = p_table
      and n.nspname = 'public'
      and c.relkind = 'i'
      and i.indisunique and i.indisvalid and i.indisready and i.indislive and i.indimmediate
      and i.indpred is null and i.indexprs is null
      and i.indnkeyatts = 1 and i.indnatts = 1
      and i.indkey[0] = a.attnum
      and i.indclass[0] = (
        select o.oid from pg_opclass o
        where o.opcmethod = (select m.oid from pg_am m where m.amname = 'btree')
          and o.opcintype = a.atttypid
          and o.opcdefault
      )
      and i.indcollation[0] = a.attcollation
  );
$$;

-- Validates the *named* index on public.plans(code).
-- Returns NULL when it conforms, otherwise a human-readable reason.
create or replace function app.app_index_plan_code_ok(p_name text)
returns text
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_idx    oid := to_regclass('public.' || p_name);
  v_tbl    oid := to_regclass('public.plans');
  v_kind   "char";
  v_rel    oid;
  v_ok     boolean;
  v_typ    oid;
  v_defopc oid;
  v_opc    oid;
  v_attnum smallint;
begin
  if v_idx is null then
    return 'index tidak ditemukan';
  end if;
  select c.relkind into v_kind from pg_class c where c.oid = v_idx;
  if v_kind <> 'i' then
    return 'bukan index (relkind=' || v_kind || ')';
  end if;
  select i.indrelid,
         (i.indisunique and i.indisvalid and i.indisready and i.indislive and i.indimmediate
          and i.indpred is null and i.indexprs is null
          and i.indnkeyatts = 1 and i.indnatts = 1)
    into v_rel, v_ok
    from pg_index i where i.indexrelid = v_idx;
  if v_rel is distinct from v_tbl then
    return 'index bukan pada public.plans';
  end if;
  if not v_ok then
    return 'bukan unique/valid/ready/live/immediate/non-partial/single-key';
  end if;
  select a.attnum, a.atttypid into v_attnum, v_typ
    from pg_attribute a
   where a.attrelid = v_tbl and a.attname = 'code' and not a.attisdropped;
  if v_attnum is null then
    return 'kolom plans.code tidak ditemukan';
  end if;
  if (select i.indkey[0] from pg_index i where i.indexrelid = v_idx) is distinct from v_attnum then
    return 'key bukan code';
  end if;
  select o.oid into v_defopc
    from pg_opclass o
   where o.opcmethod = (select m.oid from pg_am m where m.amname = 'btree')
     and o.opcintype = v_typ
     and o.opcdefault;
  select i.indclass[0] into v_opc from pg_index i where i.indexrelid = v_idx;
  if v_defopc is null or v_opc is distinct from v_defopc then
    return 'operator class bukan default btree';
  end if;
  if (select i.indcollation[0] from pg_index i where i.indexrelid = v_idx)
     is distinct from (select a.attcollation from pg_attribute a
                        where a.attrelid = v_tbl and a.attname = 'code' and not a.attisdropped) then
    return 'collation berbeda dari kolom';
  end if;
  return null;
end;
$$;

-- Validates the *named* partial unique index that forbids two pending manual
-- payments per tenant.
create or replace function app.app_index_pending_ok(p_name text)
returns text
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_idx    oid := to_regclass('public.' || p_name);
  v_tbl    oid := to_regclass('public.subscription_payments');
  v_kind   "char";
  v_rel    oid;
  v_ok     boolean;
  v_pred   text;
  v_norm   text;
  v_att    smallint;
  v_typ    oid;
  v_defopc oid;
  v_opc    oid;
begin
  if v_idx is null then
    return 'index tidak ditemukan';
  end if;
  select c.relkind into v_kind from pg_class c where c.oid = v_idx;
  if v_kind <> 'i' then
    return 'bukan index (relkind=' || v_kind || ')';
  end if;
  select i.indrelid,
         (i.indisunique and i.indisvalid and i.indisready and i.indislive and i.indimmediate
          and i.indpred is not null and i.indexprs is null
          and i.indnkeyatts = 1 and i.indnatts = 1)
    into v_rel, v_ok
    from pg_index i where i.indexrelid = v_idx;
  if v_rel is distinct from v_tbl then
    return 'index bukan pada public.subscription_payments';
  end if;
  if not v_ok then
    return 'bukan unique/valid/ready/live/immediate/partial/single-key';
  end if;
  select a.attnum, a.atttypid into v_att, v_typ
    from pg_attribute a
   where a.attrelid = v_tbl and a.attname = 'tenant_id' and not a.attisdropped;
  if v_att is null then
    return 'kolom tenant_id tidak ditemukan';
  end if;
  if not coalesce((select a.attnotnull from pg_attribute a
                    where a.attrelid = v_tbl and a.attname = 'tenant_id' and not a.attisdropped), false) then
    return 'tenant_id harus NOT NULL';
  end if;
  if (select i.indkey[0] from pg_index i where i.indexrelid = v_idx) is distinct from v_att then
    return 'key bukan tenant_id';
  end if;
  select o.oid into v_defopc
    from pg_opclass o
   where o.opcmethod = (select m.oid from pg_am m where m.amname = 'btree')
     and o.opcintype = v_typ
     and o.opcdefault;
  select i.indclass[0] into v_opc from pg_index i where i.indexrelid = v_idx;
  if v_defopc is null or v_opc is distinct from v_defopc then
    return 'operator class bukan default btree';
  end if;
  if (select i.indcollation[0] from pg_index i where i.indexrelid = v_idx)
     is distinct from (select a.attcollation from pg_attribute a
                        where a.attrelid = v_tbl and a.attname = 'tenant_id' and not a.attisdropped) then
    return 'collation berbeda dari kolom';
  end if;
  select pg_get_expr(i.indpred, i.indrelid) into v_pred
    from pg_index i where i.indexrelid = v_idx;
  v_norm := regexp_replace(lower(v_pred), '::(text|character varying|bpchar)', '', 'g');
  v_norm := regexp_replace(v_norm, '[[:space:]()]', '', 'g');
  if v_norm not in ('provider=''manual''andstatus=''pending''',
                    'status=''pending''andprovider=''manual''') then
    return 'predicate tidak setara: ' || v_pred;
  end if;
  return null;
end;
$$;

-- Validates that a text column is NOT NULL and carries exactly one CHECK of the
-- canonical form `col = ANY (ARRAY[...])` whose literal set equals p_allowed.
--
-- PostgreSQL does not expose an expression-equivalence API, so any other shape
-- is rejected (fail-closed) instead of being assumed equivalent.
create or replace function app.app_check_domain_canonical(p_table regclass, p_col text, p_allowed text[])
returns text
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
declare
  v_att        smallint;
  v_typ        oid;
  v_nn         boolean;
  k            record;
  v_n          integer := 0;
  v_norm       text;
  v_tpl        text;
  v_lits       text[];
  v_expect     text[];
  v_tpl_expect text;
begin
  if p_table is null then
    return 'relasi tidak ditemukan';
  end if;
  select a.attnum, a.atttypid, a.attnotnull into v_att, v_typ, v_nn
    from pg_attribute a
   where a.attrelid = p_table and a.attname = p_col and not a.attisdropped;
  if v_att is null then
    return 'kolom ' || p_col || ' tidak ditemukan';
  end if;
  if v_typ <> 'text'::regtype then
    return 'tipe kolom bukan text';
  end if;
  if not v_nn then
    return 'kolom ' || p_col || ' nullable (CHECK NULL lolos)';
  end if;
  v_expect := array(select x from unnest(p_allowed) x order by 1);
  if coalesce(array_length(v_expect, 1), 0) = 0 then
    return 'daftar nilai kosong';
  end if;
  v_tpl_expect := p_col || '=anyarray[' || array_to_string(array(select '?' from unnest(v_expect)), ',') || ']';

  for k in
    select c.oid, c.conkey, c.convalidated, pg_get_expr(c.conbin, c.conrelid) as expr
      from pg_constraint c
     where c.contype = 'c' and c.conrelid = p_table and c.conkey is not null and v_att = any(c.conkey)
     order by c.oid
  loop
    v_n := v_n + 1;
    if not k.convalidated then
      return 'CHECK ' || k.oid || ' NOT VALID';
    end if;
    if array_length(k.conkey, 1) <> 1 then
      return 'CHECK ' || k.oid || ' menyentuh kolom lain: ' || k.conkey::text;
    end if;
    if k.expr is null then
      return 'CHECK ' || k.oid || ' tanpa ekspresi';
    end if;
    if k.expr ~* '\mselect\M' or k.expr ~ '\.\*' then
      return 'CHECK ' || k.oid || ' memakai subquery/row-expansion';
    end if;
    v_norm := lower(k.expr);
    v_norm := regexp_replace(v_norm, '::(text|character varying|bpchar)(\[\])?', '', 'g');
    v_norm := regexp_replace(v_norm, '[[:space:]()]', '', 'g');
    v_lits := array(select m[1] from regexp_matches(v_norm, '''([^'']*)''', 'g') m order by 1);
    v_tpl := regexp_replace(v_norm, '''[^'']*''', '?', 'g');
    if v_tpl <> v_tpl_expect then
      return 'bentuk CHECK tidak dikenali: ' || v_tpl;
    end if;
    if v_lits <> v_expect then
      return 'domain CHECK tidak sama: ' || array_to_string(v_lits, ',');
    end if;
  end loop;

  if v_n = 0 then
    return 'tidak ada CHECK pada ' || p_col;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- Lock down the helpers: nothing outside the database may call them.
-- ---------------------------------------------------------------------
revoke all on function app.app_norm_text(jsonb, text) from public, anon, authenticated, service_role;
revoke all on function app.app_try_strict_ts(text) from public, anon, authenticated, service_role;
revoke all on function app.app_try_bigint(text) from public, anon, authenticated, service_role;
revoke all on function app.app_try_int(text) from public, anon, authenticated, service_role;
revoke all on function app.app_try_uuid(text) from public, anon, authenticated, service_role;
revoke all on function app.app_payment_fields(jsonb) from public, anon, authenticated, service_role;
revoke all on function app.app_is_payment_applied(jsonb) from public, anon, authenticated, service_role;
revoke all on function app.app_unique_single_col_ok(regclass, text) from public, anon, authenticated, service_role;
revoke all on function app.app_index_plan_code_ok(text) from public, anon, authenticated, service_role;
revoke all on function app.app_index_pending_ok(text) from public, anon, authenticated, service_role;
revoke all on function app.app_check_domain_canonical(regclass, text, text[]) from public, anon, authenticated, service_role;
