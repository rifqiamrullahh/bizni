-- Owner username/PIN is reserved during signup and attached atomically
-- when create_tenant inserts the owner's tenant membership.
create table public.pending_owner_credentials (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique
    check (username = lower(username) and username ~ '^[a-z0-9][a-z0-9._-]{2,29}$'),
  pin_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.pending_owner_credentials enable row level security;
revoke all on public.pending_owner_credentials from public, anon, authenticated;
grant all privileges on public.pending_owner_credentials to service_role;

create or replace function public.reserve_owner_credentials(
  p_auth_user_id uuid,
  p_email text,
  p_username text,
  p_pin text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user auth.users;
begin
  if p_username !~ '^[a-z0-9][a-z0-9._-]{2,29}$' or p_username <> lower(p_username) then
    raise exception 'Username tidak valid' using errcode = '22023';
  end if;
  if p_pin !~ '^[0-9]{6}$' then
    raise exception 'PIN harus terdiri dari 6 angka' using errcode = '22023';
  end if;
  select * into v_user from auth.users where id = p_auth_user_id for update;
  if not found or lower(v_user.email) <> lower(trim(p_email))
     or v_user.created_at < now() - interval '30 minutes' then
    raise exception 'Pendaftaran tidak valid atau sudah kedaluwarsa' using errcode = '42501';
  end if;
  if exists (select 1 from public.tenant_users where user_id = p_auth_user_id) then
    raise exception 'Akun sudah memiliki keanggotaan usaha' using errcode = '23505';
  end if;
  insert into public.pending_owner_credentials(auth_user_id, username, pin_hash)
  values (p_auth_user_id, p_username, extensions.crypt(p_pin, extensions.gen_salt('bf', 12)));
end;
$$;
revoke all on function public.reserve_owner_credentials(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.reserve_owner_credentials(uuid,text,text,text) to service_role;

create or replace function app.attach_owner_staff_credentials()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_owner boolean;
  v_username text;
  v_hash text;
begin
  select is_owner into v_is_owner from public.roles
   where id = new.role_id and tenant_id = new.tenant_id;
  if not coalesce(v_is_owner, false) then
    return new;
  end if;

  select username, pin_hash into v_username, v_hash
    from public.pending_owner_credentials where auth_user_id = new.user_id for update;
  if v_username is null then
    raise exception 'Username dan PIN Owner belum disiapkan saat pendaftaran' using errcode = '23514';
  end if;

  insert into public.staff_accounts(tenant_id, tenant_user_id, username, pin_hash, created_by)
  values (new.tenant_id, new.id, v_username, v_hash, new.user_id);
  delete from public.pending_owner_credentials where auth_user_id = new.user_id;
  return new;
end;
$$;
revoke all on function app.attach_owner_staff_credentials() from public, anon, authenticated;
create trigger trg_attach_owner_staff_credentials
after insert on public.tenant_users
for each row execute function app.attach_owner_staff_credentials();
