-- Remove the manual tenant slug from employee sign-in.
-- A globally unique username lets the server identify the correct tenant safely.
alter table public.staff_accounts
  drop constraint if exists staff_accounts_tenant_id_username_key;

alter table public.staff_accounts
  add constraint staff_accounts_username_key unique (username);

drop function if exists public.verify_staff_login(text, text, text);

create or replace function public.verify_staff_login(
  p_username text,
  p_pin text
)
returns table (auth_user_id uuid, tenant_user_id uuid)
language sql
security definer
set search_path = public, extensions
as $$
  select tu.user_id, tu.id
  from public.staff_accounts sa
  join public.tenant_users tu
    on tu.id = sa.tenant_user_id
   and tu.tenant_id = sa.tenant_id
  join public.tenants t on t.id = sa.tenant_id
  where sa.username = lower(trim(p_username))
    and tu.status = 'active'
    and t.status = 'active'
    and p_pin ~ '^[0-9]{6}$'
    and sa.pin_hash = extensions.crypt(p_pin, sa.pin_hash)
  limit 1;
$$;

revoke all on function public.verify_staff_login(text, text) from public, anon, authenticated;
grant execute on function public.verify_staff_login(text, text) to service_role;
