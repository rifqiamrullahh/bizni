-- Fix invitation token hashing with pgcrypto installed in Supabase's extensions schema.
create or replace function public.accept_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_inv public.tenant_invitations;
  v_tu uuid;
begin
  if v_uid is null then
    raise exception 'Anda harus login' using errcode = '28000';
  end if;
  select lower(email) into v_email from auth.users where id = v_uid;
  select * into v_inv from public.tenant_invitations
  where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and accepted_at is null and revoked_at is null and expires_at > now()
  for update;
  if not found then
    raise exception 'Undangan tidak valid atau sudah kedaluwarsa';
  end if;
  if lower(v_inv.email) <> v_email then
    raise exception 'Undangan ini ditujukan untuk email lain';
  end if;
  if exists (select 1 from public.roles r where r.id = v_inv.role_id and r.is_owner) then
    raise exception 'Role owner tidak dapat diberikan lewat undangan';
  end if;

  insert into public.tenant_users (tenant_id, user_id, role_id, all_branches, status)
  values (v_inv.tenant_id, v_uid, v_inv.role_id, v_inv.all_branches, 'active')
  on conflict (tenant_id, user_id) do update
    set role_id = excluded.role_id, all_branches = excluded.all_branches, status = 'active'
  returning id into v_tu;

  delete from public.tenant_user_branches where tenant_user_id = v_tu;
  insert into public.tenant_user_branches (tenant_id, tenant_user_id, branch_id)
  select v_inv.tenant_id, v_tu, b from unnest(v_inv.branch_ids) b;

  update public.tenant_invitations set accepted_at = now(), accepted_by = v_uid where id = v_inv.id;
  return v_inv.tenant_id;
end;
$$;
revoke all on function public.accept_invitation(text) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;
