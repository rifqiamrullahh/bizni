-- Internal staff identities: employees authenticate with tenant username + PIN.
create table public.staff_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  tenant_user_id uuid not null,
  username text not null check (username = lower(username) and username ~ '^[a-z0-9][a-z0-9._-]{2,29}$'),
  pin_hash text not null,
  created_by uuid not null references auth.users(id),
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, username),
  unique (tenant_user_id),
  foreign key (tenant_id, tenant_user_id)
    references public.tenant_users(tenant_id, id) on delete cascade
);
create index idx_staff_accounts_tenant_username on public.staff_accounts(tenant_id, username);
create trigger trg_staff_accounts_updated before update on public.staff_accounts
  for each row execute function app.touch_updated_at();

alter table public.staff_accounts enable row level security;
revoke all on public.staff_accounts from anon, authenticated;
grant all privileges on public.staff_accounts to service_role;

create or replace function public.create_staff_account(
  p_tenant_id uuid,
  p_tenant_user_id uuid,
  p_username text,
  p_pin text,
  p_created_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_id uuid;
begin
  if p_username !~ '^[a-z0-9][a-z0-9._-]{2,29}$' or p_username <> lower(p_username) then
    raise exception 'Username tidak valid' using errcode = '22023';
  end if;
  if p_pin !~ '^[0-9]{6}$' then
    raise exception 'PIN harus terdiri dari 6 angka' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.tenant_users
    where id = p_tenant_user_id and tenant_id = p_tenant_id and status = 'active'
  ) then
    raise exception 'Akun karyawan tidak valid' using errcode = '23503';
  end if;
  insert into public.staff_accounts(tenant_id, tenant_user_id, username, pin_hash, created_by)
  values (p_tenant_id, p_tenant_user_id, p_username, extensions.crypt(p_pin, extensions.gen_salt('bf', 12)), p_created_by)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.create_staff_account(uuid,uuid,text,text,uuid) from public, anon, authenticated;
grant execute on function public.create_staff_account(uuid,uuid,text,text,uuid) to service_role;

create or replace function public.verify_staff_login(
  p_tenant_slug text,
  p_username text,
  p_pin text
)
returns table (auth_user_id uuid)
language sql
security definer
set search_path = public, extensions
as $$
  select tu.user_id
  from public.staff_accounts sa
  join public.tenant_users tu on tu.id = sa.tenant_user_id and tu.tenant_id = sa.tenant_id
  join public.tenants t on t.id = sa.tenant_id
  where t.slug = lower(trim(p_tenant_slug))
    and sa.username = lower(trim(p_username))
    and tu.status = 'active'
    and t.status = 'active'
    and p_pin ~ '^[0-9]{6}$'
    and sa.pin_hash = extensions.crypt(p_pin, sa.pin_hash)
  limit 1;
$$;
revoke all on function public.verify_staff_login(text,text,text) from public, anon, authenticated;
grant execute on function public.verify_staff_login(text,text,text) to service_role;
