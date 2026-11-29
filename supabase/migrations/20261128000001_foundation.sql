-- =====================================================================
-- KasirPro — 0001 Foundation: extensions, private schema, enums, helpers
-- =====================================================================
-- Conventions
--   * Every business table carries tenant_id and UNIQUE (tenant_id, id) so
--     child tables reference parents with COMPOSITE foreign keys
--     (tenant_id, parent_id) -> parent(tenant_id, id). This makes it
--     impossible at the database level to link rows across tenants.
--   * Money is stored as BIGINT whole Rupiah. Never numeric/float.
--   * Quantities are NUMERIC(14,3) (supports kg / meter).
--   * Percentages are stored as basis points (1 bp = 0.01%) in INTEGER.
--   * Private helper functions live in schema "app" (not exposed by the
--     PostgREST API). Public RPCs live in "public".
-- =====================================================================

create extension if not exists pgcrypto;

create schema if not exists app;
grant usage on schema app to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.tenant_status as enum ('active', 'suspended', 'closed');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'canceled', 'suspended');
create type public.member_status as enum ('active', 'invited', 'disabled');
create type public.record_status as enum ('active', 'inactive');
create type public.stock_movement_type as enum (
  'initial', 'sale', 'sale_void', 'sale_return',
  'purchase_receipt', 'purchase_return',
  'adjustment_in', 'adjustment_out', 'damage', 'opname',
  'transfer_out', 'transfer_in'
);
create type public.sale_status as enum ('completed', 'voided', 'partially_returned', 'returned');
create type public.payment_status as enum ('paid', 'partial', 'unpaid');
create type public.payment_type as enum ('cash', 'transfer', 'qris', 'ewallet', 'card', 'credit');
create type public.discount_kind as enum ('percent', 'amount');
create type public.document_status as enum ('draft', 'confirmed', 'completed', 'canceled');
create type public.receivable_status as enum ('open', 'partial', 'paid', 'written_off', 'canceled');
create type public.sync_event_status as enum ('applied', 'duplicate', 'conflict', 'failed');
create type public.barcode_format as enum ('EAN13', 'EAN8', 'UPC', 'CODE128', 'CODE39');

-- ---------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------
create or replace function app.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Immutable ledger guard: block UPDATE / DELETE on append-only tables.
create or replace function app.forbid_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Tabel % bersifat append-only (ledger); perubahan tidak diizinkan', tg_table_name
    using errcode = 'P0001';
end;
$$;

-- Current authenticated user id (Supabase auth.uid()).
create or replace function app.current_user_id()
returns uuid
language sql
stable
as $$
  select auth.uid();
$$;

-- True when the write is performed by the server (service_role) or inside
-- a SECURITY DEFINER function (current_user = function owner) — never for
-- direct client writes, which always execute as "authenticated" or "anon".
-- Deliberately does not depend on the owner's role name.
create or replace function app.is_trusted_writer()
returns boolean
language sql
stable
as $$
  select current_user not in ('authenticated', 'anon');
$$;

alter default privileges in schema app grant execute on functions to authenticated, service_role;
