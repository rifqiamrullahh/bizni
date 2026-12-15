-- Shared fixed-window rate-limit counters for multi-instance/serverless deployments.
create table public.rate_limit_counters (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  hit_count integer not null check (hit_count > 0),
  updated_at timestamptz not null
);
revoke all on public.rate_limit_counters from public, anon, authenticated, service_role;

create or replace function public.consume_rate_limit(p_key_hash text, p_window_ms integer)
returns table(hit_count integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window interval;
begin
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$'
     or p_window_ms is null or p_window_ms < 1000 or p_window_ms > 86400000 then
    raise exception 'Parameter rate limit tidak valid' using errcode = '22023';
  end if;

  v_window := make_interval(secs => p_window_ms::double precision / 1000.0);

  return query
  insert into public.rate_limit_counters as current_counter
    (key_hash, window_started_at, hit_count, updated_at)
  values (p_key_hash, v_now, 1, v_now)
  on conflict (key_hash) do update
    set window_started_at = case
          when current_counter.window_started_at + v_window <= v_now then v_now
          else current_counter.window_started_at
        end,
        hit_count = case
          when current_counter.window_started_at + v_window <= v_now then 1
          else current_counter.hit_count + 1
        end,
        updated_at = v_now
  returning rate_limit_counters.hit_count, rate_limit_counters.window_started_at + v_window;

  -- Opportunistic cleanup of expired keys to keep the shared table bounded.
  if mod(abs(hashtext(p_key_hash))::bigint, 100) = 0 then
    delete from public.rate_limit_counters
    where updated_at < v_now - interval '2 days';
  end if;
end;
$$;
revoke all on function public.consume_rate_limit(text, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer) to service_role;
