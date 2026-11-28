-- =====================================================================
-- KasirPro — 0002 Platform & tenancy
-- profiles, plans, tenants, subscriptions, subscription_payments,
-- roles, permissions, role_permissions, tenant_users, tenant_user_branches,
-- tenant_invitations, branches, warehouses, audit_logs
-- =====================================================================

-- ---------------------------------------------------------------------
-- profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text check (phone is null or phone ~ '^[0-9+]{6,20}$'),
  avatar_url text,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function app.touch_updated_at();

-- Users must never be able to promote themselves to super admin.
create or replace function app.protect_profile_columns()
returns trigger
language plpgsql
as $$
begin
  if new.is_super_admin is distinct from old.is_super_admin
     and not app.is_trusted_writer() then
    raise exception 'Tidak diizinkan mengubah status super admin';
  end if;
  return new;
end;
$$;
create trigger trg_profiles_protect before update on public.profiles
  for each row execute function app.protect_profile_columns();

-- Create profile automatically when a user signs up.
create or replace function app.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(left(new.raw_user_meta_data ->> 'full_name', 120), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- ---------------------------------------------------------------------
-- plans & tenants & subscriptions
-- ---------------------------------------------------------------------
create table public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_-]{2,40}$'),
  name text not null,
  description text,
  price_monthly bigint not null default 0 check (price_monthly >= 0),
  price_yearly bigint not null default 0 check (price_yearly >= 0),
  max_branches integer not null default 1 check (max_branches > 0),
  max_users integer not null default 3 check (max_users > 0),
  max_products integer not null default 500 check (max_products > 0),
  features jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger trg_plans_updated before update on public.plans
  for each row execute function app.touch_updated_at();

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$'),
  business_type text not null default 'retail',
  owner_id uuid not null references public.profiles (id),
  status public.tenant_status not null default 'active',
  suspended_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_tenants_owner on public.tenants (owner_id);
create trigger trg_tenants_updated before update on public.tenants
  for each row execute function app.touch_updated_at();

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  plan_id uuid not null references public.plans (id),
  status public.subscription_status not null default 'trialing',
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly')),
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null,
  cancel_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id)
);
create trigger trg_subscriptions_updated before update on public.subscriptions
  for each row execute function app.touch_updated_at();

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  subscription_id uuid not null references public.subscriptions (id) on delete cascade,
  plan_id uuid not null references public.plans (id),
  provider text not null check (provider in ('midtrans', 'xendit', 'manual')),
  provider_reference text not null,
  amount bigint not null check (amount >= 0),
  status text not null check (status in ('pending', 'paid', 'failed', 'expired', 'refunded')),
  period_months integer not null default 1 check (period_months > 0),
  paid_at timestamptz,
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_reference)
);
create index idx_sub_payments_tenant on public.subscription_payments (tenant_id, created_at desc);
create trigger trg_sub_payments_updated before update on public.subscription_payments
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------
-- RBAC: permissions are global, roles are per tenant (copied from defaults)
-- ---------------------------------------------------------------------
create table public.permissions (
  code text primary key check (code ~ '^[a-z_]+\.[a-z_]+$'),
  module text not null,
  description text not null
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  code text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  name text not null,
  description text,
  is_owner boolean not null default false,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, code),
  unique (tenant_id, id)
);
create trigger trg_roles_updated before update on public.roles
  for each row execute function app.touch_updated_at();

create table public.role_permissions (
  tenant_id uuid not null,
  role_id uuid not null,
  permission_code text not null references public.permissions (code) on delete cascade,
  primary key (role_id, permission_code),
  foreign key (tenant_id, role_id) references public.roles (tenant_id, id) on delete cascade
);
create index idx_role_permissions_tenant on public.role_permissions (tenant_id);

-- ---------------------------------------------------------------------
-- branches & warehouses
-- ---------------------------------------------------------------------
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9-]{1,12}$'),
  name text not null check (char_length(name) between 2 and 120),
  address text,
  phone text,
  status public.record_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, code),
  unique (tenant_id, id)
);
create trigger trg_branches_updated before update on public.branches
  for each row execute function app.touch_updated_at();

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  branch_id uuid not null,
  code text not null check (code ~ '^[A-Z0-9-]{1,16}$'),
  name text not null,
  is_default boolean not null default false,
  status public.record_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, code),
  unique (tenant_id, id),
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id)
);
-- exactly one default (selling) warehouse per branch
create unique index uq_warehouses_default_per_branch on public.warehouses (branch_id) where is_default;
create trigger trg_warehouses_updated before update on public.warehouses
  for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------
-- tenant membership
-- ---------------------------------------------------------------------
create table public.tenant_users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role_id uuid not null,
  status public.member_status not null default 'active',
  all_branches boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, user_id),
  unique (tenant_id, id),
  foreign key (tenant_id, role_id) references public.roles (tenant_id, id)
);
create index idx_tenant_users_user on public.tenant_users (user_id) where status = 'active';
create trigger trg_tenant_users_updated before update on public.tenant_users
  for each row execute function app.touch_updated_at();

create table public.tenant_user_branches (
  tenant_id uuid not null,
  tenant_user_id uuid not null,
  branch_id uuid not null,
  primary key (tenant_user_id, branch_id),
  foreign key (tenant_id, tenant_user_id) references public.tenant_users (tenant_id, id) on delete cascade,
  foreign key (tenant_id, branch_id) references public.branches (tenant_id, id) on delete cascade
);

create table public.tenant_invitations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role_id uuid not null,
  all_branches boolean not null default false,
  branch_ids uuid[] not null default '{}',
  token_hash text not null unique,
  invited_by uuid not null references public.profiles (id),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, role_id) references public.roles (tenant_id, id) on delete cascade
);
create index idx_invitations_tenant on public.tenant_invitations (tenant_id, created_at desc);

-- ---------------------------------------------------------------------
-- audit_logs (append-only)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  tenant_id uuid references public.tenants (id) on delete cascade,
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  old_data jsonb,
  new_data jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index idx_audit_logs_tenant on public.audit_logs (tenant_id, created_at desc);
create index idx_audit_logs_entity on public.audit_logs (entity_type, entity_id);
create trigger trg_audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function app.forbid_mutation();

-- Generic row-change audit trigger.
create or replace function app.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid;
  v_id text;
  v_old jsonb;
  v_new jsonb;
begin
  if tg_op = 'DELETE' then
    v_old := to_jsonb(old);
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    if v_old - 'updated_at' = v_new - 'updated_at' then
      return new; -- no meaningful change
    end if;
  else
    v_new := to_jsonb(new);
  end if;
  v_tenant := coalesce((v_new ->> 'tenant_id')::uuid, (v_old ->> 'tenant_id')::uuid);
  if tg_table_name = 'tenants' then
    v_tenant := coalesce((v_new ->> 'id')::uuid, (v_old ->> 'id')::uuid);
  end if;
  v_id := coalesce(v_new ->> 'id', v_old ->> 'id');
  insert into public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, old_data, new_data)
  values (v_tenant, auth.uid(), lower(tg_op), tg_table_name, v_id, v_old, v_new);
  return coalesce(new, old);
end;
$$;

create trigger trg_audit_tenants after insert or update or delete on public.tenants
  for each row execute function app.audit_row_change();
create trigger trg_audit_roles after insert or update or delete on public.roles
  for each row execute function app.audit_row_change();
create trigger trg_audit_tenant_users after insert or update or delete on public.tenant_users
  for each row execute function app.audit_row_change();
create trigger trg_audit_branches after insert or update or delete on public.branches
  for each row execute function app.audit_row_change();
create trigger trg_audit_warehouses after insert or update or delete on public.warehouses
  for each row execute function app.audit_row_change();
create trigger trg_audit_subscriptions after insert or update or delete on public.subscriptions
  for each row execute function app.audit_row_change();

-- role_permissions has no id column; audit it with a dedicated trigger
create or replace function app.audit_role_permission()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, old_data, new_data)
  values (
    coalesce(new.tenant_id, old.tenant_id), auth.uid(), lower(tg_op), 'role_permissions',
    coalesce(new.role_id, old.role_id)::text,
    case when tg_op = 'DELETE' then to_jsonb(old) end,
    case when tg_op = 'INSERT' then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;
create trigger trg_audit_role_permissions after insert or delete on public.role_permissions
  for each row execute function app.audit_role_permission();
