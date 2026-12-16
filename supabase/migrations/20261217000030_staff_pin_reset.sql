create or replace function public.reset_staff_pin(
  p_tenant_id uuid,
  p_tenant_user_id uuid,
  p_pin text
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_pin !~ '^[0-9]{6}$' then
    raise exception 'PIN harus terdiri dari 6 angka' using errcode = '22023';
  end if;
  update public.staff_accounts
  set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 12))
  where tenant_id = p_tenant_id and tenant_user_id = p_tenant_user_id;
  if not found then
    raise exception 'Akun PIN karyawan tidak ditemukan' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.reset_staff_pin(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.reset_staff_pin(uuid,uuid,text) to service_role;
