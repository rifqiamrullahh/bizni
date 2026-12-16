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
