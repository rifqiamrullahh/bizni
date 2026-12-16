-- Only users with a provisioned staff identity may access tenant data.
-- This closes direct PostgREST/RLS access for email-only Owner sessions,
-- not just the Next.js dashboard and API routes.
create or replace function app.is_tenant_member(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tenant_users tu
    join public.tenants t on t.id = tu.tenant_id
    join public.staff_accounts sa
      on sa.tenant_id = tu.tenant_id and sa.tenant_user_id = tu.id
    where tu.tenant_id = p_tenant_id
      and tu.user_id = auth.uid()
      and tu.status = 'active'
      and t.status = 'active'
  );
$$;

create or replace function app.user_has_permission(
  p_user_id uuid,
  p_tenant_id uuid,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tenant_users tu
    join public.tenants t on t.id = tu.tenant_id and t.status = 'active'
    join public.roles r on r.id = tu.role_id and r.tenant_id = tu.tenant_id
    join public.staff_accounts sa
      on sa.tenant_id = tu.tenant_id and sa.tenant_user_id = tu.id
    where tu.tenant_id = p_tenant_id
      and tu.user_id = p_user_id
      and tu.status = 'active'
      and (
        r.is_owner
        or exists (
          select 1 from public.role_permissions rp
          where rp.role_id = r.id and rp.permission_code = p_permission
        )
      )
  );
$$;

create or replace function app.user_can_access_branch(
  p_user_id uuid,
  p_tenant_id uuid,
  p_branch_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tenant_users tu
    join public.tenants t on t.id = tu.tenant_id and t.status = 'active'
    join public.roles r on r.id = tu.role_id
    join public.staff_accounts sa
      on sa.tenant_id = tu.tenant_id and sa.tenant_user_id = tu.id
    where tu.tenant_id = p_tenant_id
      and tu.user_id = p_user_id
      and tu.status = 'active'
      and (
        r.is_owner
        or tu.all_branches
        or exists (
          select 1 from public.tenant_user_branches b
          where b.tenant_user_id = tu.id and b.branch_id = p_branch_id
        )
      )
  );
$$;

create or replace function public.my_permissions(p_tenant_id uuid)
returns table(permission_code text, is_owner boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.code, r.is_owner
  from public.tenant_users tu
  join public.tenants t on t.id = tu.tenant_id and t.status = 'active'
  join public.roles r on r.id = tu.role_id
  join public.staff_accounts sa
    on sa.tenant_id = tu.tenant_id and sa.tenant_user_id = tu.id
  join public.permissions p
    on r.is_owner
    or exists (select 1 from public.role_permissions rp where rp.role_id = r.id and rp.permission_code = p.code)
  where tu.tenant_id = p_tenant_id
    and tu.user_id = auth.uid()
    and tu.status = 'active';
$$;

revoke all on function app.is_tenant_member(uuid) from public, anon, authenticated;
grant execute on function app.is_tenant_member(uuid) to authenticated, service_role;
revoke all on function app.user_has_permission(uuid,uuid,text) from public, anon, authenticated;
grant execute on function app.user_has_permission(uuid,uuid,text) to authenticated, service_role;
revoke all on function app.user_can_access_branch(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function app.user_can_access_branch(uuid,uuid,uuid) to authenticated, service_role;
revoke all on function public.my_permissions(uuid) from public, anon, authenticated;
grant execute on function public.my_permissions(uuid) to authenticated, service_role;
