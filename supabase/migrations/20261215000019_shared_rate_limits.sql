-- =====================================================================
-- Bizni — 0019 Shared rate-limit counters for multi-instance deployments
-- =====================================================================

create table public.rate_limit_buckets (
  key text primary key check (char_length(key) between 1 and 200),
  window_started_at timestamptz not null,
  hit_count bigint not null check (hit_count > 0),
  updated_at timestamptz not null default now()
);

alter table public.rate_limit_buckets enable row level security;
revoke all on public.rate_limit_buckets from public, anon, authenticated;
grant select, insert, update, delete on public.rate_limit_buckets to service_role;

create or replace function public.consume_rate_limit(p_key text, p_window_ms integer)
returns table(hit_count bigint, reset_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_started timestamptz;
  v_hits bigint;
  v_window interval;
begin
  if p_key is null or char_length(p_key) < 1 or char_length(p_key) > 200
     or p_window_ms is null or p_window_ms < 100 or p_window_ms > 86400000 then
    raise exception 'Parameter rate limit tidak valid' using errcode = '22023';
  end if;

  v_window := make_interval(secs => p_window_ms::double precision / 1000);

  insert into public.rate_limit_buckets as current_bucket (key, window_started_at, hit_count, updated_at)
  values (p_key, v_now, 1, v_now)
  on conflict (key) do update
    set window_started_at = case
          when current_bucket.window_started_at + v_window <= v_now then v_now
          else current_bucket.window_started_at
        end,
        hit_count = case
          when current_bucket.window_started_at + v_window <= v_now then 1
          else current_bucket.hit_count + 1
        end,
        updated_at = v_now
  returning current_bucket.window_started_at, current_bucket.hit_count
    into v_started, v_hits;

  return query select v_hits, v_started + v_window;
end;
$$;

revoke all on function public.consume_rate_limit(text, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer) to service_role;
