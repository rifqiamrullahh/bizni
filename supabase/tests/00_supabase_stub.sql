set client_min_messages = warning;
-- Minimal emulation of the Supabase platform pieces our migrations depend on,
-- so migrations + SQL tests can run against a plain PostgreSQL 15+/16.
-- NOT applied on Supabase (it already provides these).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

-- Supabase installs pgcrypto in the dedicated extensions schema.
-- Reproduce that layout so migrations using extensions.crypt/gen_salt work in CI.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
grant usage on schema extensions to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

-- Migrations run as a NON-superuser owner (like Supabase's "postgres" role,
-- which is not a superuser) so SECURITY DEFINER + RLS behave realistically.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'migrator') then
    create role migrator nologin noinherit nobypassrls;
  end if;
end $$;
grant anon, authenticated, service_role to migrator;
grant usage on schema extensions to migrator;
grant all on schema public to migrator;
grant create on database current_database_placeholder to migrator;
alter table auth.users owner to migrator;
grant usage, create on schema auth to migrator;
-- Supabase sets these default privileges FOR the owning role.
alter default privileges for role migrator in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role migrator in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges for role migrator in schema public grant execute on functions to anon, authenticated, service_role;
