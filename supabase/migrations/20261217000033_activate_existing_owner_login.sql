-- Allow existing Owner memberships (created before username/PIN signup)
-- to activate their own operational login after authenticating by email.
create or replace function public.activate_owner_login(
  p_username text,
  p_pin text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user uuid := auth.uid();
  v_tenant_user public.tenant_users;
  v_is_owner boolean;
begin
  if v_user is null then
    raise exception 'Silakan login dengan email Owner terlebih dahulu' using errcode = '42501';
  end if;
  if p_username !~ '^[a-z0-9][a-z0-9._-]{2,29}$' or p_username <> lower(p_username) then
    raise exception 'Username tidak valid' using errcode = '22023';
  end if;
  if p_pin !~ '^[0-9]{6}$' then
    raise exception 'PIN harus terdiri dari 6 angka' using errcode = '22023';
  end if;

  select tu.* into v_tenant_user
  from public.tenant_users tu
  join public.roles r on r.id = tu.role_id and r.tenant_id = tu.tenant_id
  join public.tenants t on t.id = tu.tenant_id
  where tu.user_id = v_user and tu.status = 'active'
    and r.is_owner = true and t.status = 'active'
  order by tu.created_at
  limit 1
  for update of tu;

  if not found then
    raise exception 'Akun ini bukan Owner usaha aktif' using errcode = '42501';
  end if;
  if exists (select 1 from public.staff_accounts where tenant_user_id = v_tenant_user.id) then
    raise exception 'Akun Owner sudah memiliki username dan PIN' using errcode = '23505';
  end if;

  insert into public.staff_accounts(tenant_id, tenant_user_id, username, pin_hash, created_by)
  values (v_tenant_user.tenant_id, v_tenant_user.id, p_username,
    extensions.crypt(p_pin, extensions.gen_salt('bf', 12)), v_user);
end;
$$;
revoke all on function public.activate_owner_login(text,text) from public, anon;
grant execute on function public.activate_owner_login(text,text) to authenticated;
