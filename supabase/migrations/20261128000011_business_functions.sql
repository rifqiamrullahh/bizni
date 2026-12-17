-- =====================================================================
-- KasirPro — 0011 Business functions (atomic, server-validated)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Platform plans (configuration data editable by Super Admin)
-- ---------------------------------------------------------------------
insert into public.plans (code, name, description, price_monthly, price_yearly, max_branches, max_users, max_products, sort_order)
values
  ('trial', 'Trial 14 Hari', 'Coba semua fitur dasar', 0, 0, 1, 3, 200, 0),
  ('basic', 'Basic', 'UMKM satu toko', 99000, 990000, 1, 3, 1000, 1),
  ('pro', 'Pro', 'Toko berkembang dengan beberapa cabang', 249000, 2490000, 3, 10, 10000, 2),
  ('enterprise', 'Enterprise', 'Jaringan toko & minimarket', 599000, 5990000, 50, 200, 200000, 3)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------
-- Subscription & plan limits
-- ---------------------------------------------------------------------
create or replace function app.tenant_plan(p_tenant uuid)
returns public.plans
language sql
stable
security definer
set search_path = public
as $$
  select pl.* from public.subscriptions s join public.plans pl on pl.id = s.plan_id where s.tenant_id = p_tenant;
$$;

-- Operational if subscription active/trialing and within period (+3 day grace).
create or replace function app.tenant_subscription_ok(p_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.subscriptions s join public.tenants t on t.id = s.tenant_id
    where s.tenant_id = p_tenant
      and t.status = 'active'
      and s.status in ('trialing', 'active', 'past_due')
      and s.current_period_end + interval '3 days' > now()
  );
$$;

create or replace function app.enforce_plan_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan public.plans;
  v_count integer;
begin
  v_plan := app.tenant_plan(new.tenant_id);
  if v_plan.id is null then
    return new; -- tenant bootstrap (subscription created at end of create_tenant)
  end if;
  if tg_table_name = 'products' then
    select count(*) into v_count from public.products where tenant_id = new.tenant_id and deleted_at is null;
    if v_count >= v_plan.max_products then
      raise exception 'Batas produk paket % (%) tercapai', v_plan.name, v_plan.max_products using errcode = 'P0003';
    end if;
  elsif tg_table_name = 'branches' then
    select count(*) into v_count from public.branches where tenant_id = new.tenant_id and status = 'active';
    if v_count >= v_plan.max_branches then
      raise exception 'Batas cabang paket % (%) tercapai', v_plan.name, v_plan.max_branches using errcode = 'P0003';
    end if;
  elsif tg_table_name = 'tenant_users' then
    select count(*) into v_count from public.tenant_users where tenant_id = new.tenant_id and status = 'active';
    if v_count >= v_plan.max_users then
      raise exception 'Batas pengguna paket % (%) tercapai', v_plan.name, v_plan.max_users using errcode = 'P0003';
    end if;
  end if;
  return new;
end;
$$;
create trigger trg_products_plan_limit before insert on public.products
  for each row execute function app.enforce_plan_limits();
create trigger trg_branches_plan_limit before insert on public.branches
  for each row execute function app.enforce_plan_limits();
create trigger trg_tenant_users_plan_limit before insert on public.tenant_users
  for each row execute function app.enforce_plan_limits();

-- ---------------------------------------------------------------------
-- Document numbering: <PREFIX>-<BRANCH>-<PERIOD>-<SEQ>
-- ---------------------------------------------------------------------
create or replace function app.next_document_number(p_tenant uuid, p_branch uuid, p_doc text, p_prefix text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reset text;
  v_tz text;
  v_local date;
  v_period date;
  v_val integer;
  v_code text;
  v_stamp text;
begin
  select invoice_reset, timezone into v_reset, v_tz from public.store_settings where tenant_id = p_tenant;
  v_local := (now() at time zone coalesce(v_tz, 'Asia/Jakarta'))::date;
  v_period := case coalesce(v_reset, 'daily')
    when 'daily' then v_local
    when 'monthly' then date_trunc('month', v_local)::date
    when 'yearly' then date_trunc('year', v_local)::date
    else date '2000-01-01'
  end;
  insert into public.invoice_sequences as s (tenant_id, branch_id, doc_type, period, last_value)
  values (p_tenant, p_branch, p_doc, v_period, 1)
  on conflict (branch_id, doc_type, period) do update set last_value = s.last_value + 1
  returning last_value into v_val;

  select code into v_code from public.branches where id = p_branch and tenant_id = p_tenant;
  v_stamp := case coalesce(v_reset, 'daily')
    when 'daily' then to_char(v_period, 'YYYYMMDD')
    when 'monthly' then to_char(v_period, 'YYYYMM')
    when 'yearly' then to_char(v_period, 'YYYY')
    else null
  end;
  return concat_ws('-', p_prefix, v_code, v_stamp, lpad(v_val::text, case when v_stamp is null then 6 else 4 end, '0'));
end;
$$;

-- ---------------------------------------------------------------------
-- Onboarding: create tenant with defaults. Callable by any logged-in user.
-- ---------------------------------------------------------------------
create or replace function public.create_tenant(
  p_name text,
  p_slug text,
  p_business_type text,
  p_branch_name text,
  p_phone text default null,
  p_address text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tenant uuid;
  v_branch uuid;
  v_role uuid;
  v_owner_role uuid;
  v_plan uuid;
  v_count integer;
  t record;
begin
  if v_uid is null then
    raise exception 'Anda harus login' using errcode = '28000';
  end if;
  if not exists (select 1 from auth.users u where u.id = v_uid and u.email_confirmed_at is not null) then
    raise exception 'Verifikasi email terlebih dahulu' using errcode = '28000';
  end if;
  select count(*) into v_count from public.tenants where owner_id = v_uid;
  if v_count >= 5 then
    raise exception 'Satu akun maksimal memiliki 5 usaha';
  end if;
  if p_business_type not in ('retail','minimarket','batik','oleh_oleh','fashion','elektronik','kelontong','umkm','lainnya') then
    raise exception 'Jenis usaha tidak valid';
  end if;

  insert into public.tenants (name, slug, business_type, owner_id)
  values (trim(p_name), lower(trim(p_slug)), p_business_type, v_uid)
  returning id into v_tenant;

  for t in select * from app.role_templates order by is_owner desc, code loop
    insert into public.roles (tenant_id, code, name, description, is_owner, is_system)
    values (v_tenant, t.code, t.name, t.description, t.is_owner, true)
    returning id into v_role;
    insert into public.role_permissions (tenant_id, role_id, permission_code)
    select v_tenant, v_role, unnest(t.permissions);
    if t.is_owner then v_owner_role := v_role; end if;
  end loop;

  insert into public.tenant_users (tenant_id, user_id, role_id, all_branches)
  values (v_tenant, v_uid, v_owner_role, true);

  insert into public.branches (tenant_id, code, name, address, phone)
  values (v_tenant, 'PST', trim(p_branch_name), p_address, p_phone)
  returning id into v_branch;

  insert into public.warehouses (tenant_id, branch_id, code, name, is_default)
  values (v_tenant, v_branch, 'GD-PST', 'Gudang ' || trim(p_branch_name), true);

  insert into public.store_settings (tenant_id, store_name, address, whatsapp)
  values (v_tenant, trim(p_name), p_address, p_phone);

  insert into public.receipt_templates (tenant_id, name, paper_width, footer_text, is_default)
  values (v_tenant, 'Default', '58', 'Terima kasih telah berbelanja', true);

  insert into public.payment_methods (tenant_id, type, name, sort_order) values
    (v_tenant, 'cash', 'Tunai', 1),
    (v_tenant, 'transfer', 'Transfer Bank', 2),
    (v_tenant, 'qris', 'QRIS', 3),
    (v_tenant, 'ewallet', 'E-Wallet', 4),
    (v_tenant, 'card', 'Kartu Debit/Kredit', 5),
    (v_tenant, 'credit', 'Tempo / Piutang', 6);

  insert into public.units (tenant_id, name, allow_decimal) values
    (v_tenant, 'pcs', false), (v_tenant, 'kg', true), (v_tenant, 'meter', true),
    (v_tenant, 'lusin', false), (v_tenant, 'box', false), (v_tenant, 'pack', false);

  insert into public.loyalty_rules (tenant_id) values (v_tenant);

  select id into v_plan from public.plans where code = 'trial';
  if v_plan is null then
    select id into v_plan from public.plans where is_active order by price_monthly, sort_order limit 1;
  end if;
  insert into public.subscriptions (tenant_id, plan_id, status, current_period_end)
  values (v_tenant, v_plan, 'trialing', now() + interval '14 days');

  return v_tenant;
exception
  when unique_violation then
    raise exception 'Alamat toko (slug) sudah digunakan' using errcode = '23505';
end;
$$;
revoke all on function public.create_tenant(text, text, text, text, text, text) from public, anon;
grant execute on function public.create_tenant(text, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------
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

-- Member management (server-only; actor validated inside).
create or replace function public.update_member_access(
  p_tenant uuid, p_actor uuid, p_tenant_user_id uuid, p_role_id uuid,
  p_status public.member_status, p_all_branches boolean, p_branch_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.tenant_users;
  v_target_is_owner boolean;
begin
  if not app.user_has_permission(p_actor, p_tenant, 'users.manage') then
    raise exception 'Tidak memiliki izin mengelola karyawan' using errcode = '42501';
  end if;
  select * into v_target from public.tenant_users where id = p_tenant_user_id and tenant_id = p_tenant for update;
  if not found then
    raise exception 'Karyawan tidak ditemukan';
  end if;
  select r.is_owner into v_target_is_owner from public.roles r where r.id = v_target.role_id;
  if v_target_is_owner then
    raise exception 'Akses owner tidak dapat diubah';
  end if;
  if exists (select 1 from public.roles r where r.id = p_role_id and r.tenant_id = p_tenant and r.is_owner) then
    raise exception 'Role owner tidak dapat diberikan';
  end if;
  if v_target.user_id = p_actor then
    raise exception 'Tidak dapat mengubah akses diri sendiri';
  end if;
  update public.tenant_users
    set role_id = p_role_id, status = p_status, all_branches = p_all_branches
  where id = p_tenant_user_id;
  delete from public.tenant_user_branches where tenant_user_id = p_tenant_user_id;
  insert into public.tenant_user_branches (tenant_id, tenant_user_id, branch_id)
  select p_tenant, p_tenant_user_id, b from unnest(coalesce(p_branch_ids, '{}')) b;
end;
$$;
revoke all on function public.update_member_access(uuid, uuid, uuid, uuid, public.member_status, boolean, uuid[]) from public, anon, authenticated;
grant execute on function public.update_member_access(uuid, uuid, uuid, uuid, public.member_status, boolean, uuid[]) to service_role;

-- ---------------------------------------------------------------------
-- commit_sale — the ONLY way a sale is written.
-- Called by the Next.js server (service_role) after it has recomputed all
-- prices & totals from the database using the shared pricing engine.
-- This function re-validates every invariant again (defense in depth),
-- writes the sale, items, payments, discounts, stock movements and
-- receivable in ONE transaction, and is idempotent on client_tx_id.
-- ---------------------------------------------------------------------
create or replace function public.commit_sale(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tenant uuid := (p ->> 'tenant_id')::uuid;
  v_user uuid := (p ->> 'user_id')::uuid;
  v_branch uuid := (p ->> 'branch_id')::uuid;
  v_tx uuid := (p ->> 'client_tx_id')::uuid;
  v_customer uuid := nullif(p ->> 'customer_id', '')::uuid;
  v_source text := coalesce(p ->> 'source', 'online');
  v_subtotal bigint := (p ->> 'subtotal')::bigint;
  v_item_disc bigint := (p ->> 'item_discount_total')::bigint;
  v_trx_disc bigint := coalesce((p ->> 'transaction_discount')::bigint, 0);
  v_taxable bigint := (p ->> 'taxable_amount')::bigint;
  v_tax_rate integer := coalesce((p ->> 'tax_rate_bp')::integer, 0);
  v_tax_inclusive boolean := coalesce((p ->> 'tax_inclusive')::boolean, false);
  v_tax bigint := coalesce((p ->> 'tax_amount')::bigint, 0);
  v_shipping bigint := coalesce((p ->> 'shipping_fee')::bigint, 0);
  v_grand bigint := (p ->> 'grand_total')::bigint;
  v_due bigint := coalesce((p ->> 'due_amount')::bigint, 0);
  v_change_in bigint := coalesce((p ->> 'change_amount')::bigint, 0);
  v_needs_review boolean := coalesce((p ->> 'needs_review')::boolean, false);
  v_review text := nullif(p ->> 'review_reason', '');
  v_settings public.store_settings;
  v_existing record;
  v_wh uuid;
  v_sale_id uuid := gen_random_uuid();
  v_item_id uuid;
  v_invoice text;
  v_item jsonb;
  v_pay jsonb;
  v_var record;
  v_cust record;
  v_pm record;
  v_bal numeric(14,3);
  v_qty numeric(14,3);
  v_price bigint;
  v_line_sub bigint;
  v_sum_sub bigint := 0;
  v_sum_disc bigint := 0;
  v_sum_cost bigint := 0;
  v_paid bigint := 0;
  v_tendered bigint := 0;
  v_change bigint := 0;
  v_cash bigint := 0;
  v_allowed boolean;
  v_is_member boolean := false;
  r record;
begin
  if v_tenant is null or v_user is null or v_branch is null or v_tx is null then
    raise exception 'Payload transaksi tidak lengkap' using errcode = '22023';
  end if;

  -- Idempotency: serialise concurrent attempts for the same client_tx_id.
  perform pg_advisory_xact_lock(hashtextextended(v_tenant::text || ':' || v_tx::text, 0));
  select id, invoice_number into v_existing from public.sales where tenant_id = v_tenant and client_tx_id = v_tx;
  if found then
    return jsonb_build_object('sale_id', v_existing.id, 'invoice_number', v_existing.invoice_number, 'duplicate', true);
  end if;

  -- Authorization (actor identity comes from the verified server session)
  if not app.user_has_permission(v_user, v_tenant, 'sales.create') then
    raise exception 'Tidak memiliki izin membuat transaksi' using errcode = '42501';
  end if;
  if not app.user_can_access_branch(v_user, v_tenant, v_branch) then
    raise exception 'Tidak memiliki akses ke cabang ini' using errcode = '42501';
  end if;
  if not app.tenant_subscription_ok(v_tenant) then
    raise exception 'Langganan tidak aktif. Hubungi pemilik toko.' using errcode = 'P0004';
  end if;
  if not exists (select 1 from public.branches where id = v_branch and tenant_id = v_tenant and status = 'active') then
    raise exception 'Cabang tidak aktif' using errcode = '22023';
  end if;

  select * into v_settings from public.store_settings where tenant_id = v_tenant;
  select id into v_wh from public.warehouses
  where tenant_id = v_tenant and branch_id = v_branch and is_default and status = 'active';
  if v_wh is null then
    raise exception 'Cabang belum memiliki gudang penjualan default' using errcode = '22023';
  end if;

  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'Keranjang kosong' using errcode = '22023';
  end if;
  if jsonb_array_length(p -> 'items') > 500 then
    raise exception 'Terlalu banyak item dalam satu transaksi' using errcode = '22023';
  end if;

  if v_customer is not null then
    select id, is_member, deleted_at into v_cust from public.customers where id = v_customer and tenant_id = v_tenant;
    if not found or v_cust.deleted_at is not null then
      raise exception 'Pelanggan tidak ditemukan' using errcode = '22023';
    end if;
    v_is_member := v_cust.is_member;
  end if;

  -- Tax configuration must match tenant settings (never trust client)
  if v_settings.tax_enabled then
    if v_tax_rate <> v_settings.tax_rate_bp or v_tax_inclusive <> v_settings.tax_inclusive then
      raise exception 'Konfigurasi pajak tidak sesuai pengaturan toko' using errcode = '22023';
    end if;
  elsif v_tax <> 0 or v_tax_rate <> 0 then
    raise exception 'Pajak tidak aktif untuk toko ini' using errcode = '22023';
  end if;

  -- ---- Validate items & arithmetic --------------------------------
  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    v_qty := (v_item ->> 'quantity')::numeric;
    v_price := (v_item ->> 'unit_price')::bigint;
    if v_qty is null or v_qty <= 0 or v_price is null or v_price < 0 then
      raise exception 'Kuantitas / harga item tidak valid' using errcode = '22023';
    end if;
    select pv.id, pv.sell_price, pv.member_price, pv.wholesale_price, pv.wholesale_min_qty, pv.cost_price,
           p2.track_stock, coalesce(u.allow_decimal, false) as allow_decimal,
           bp.sell_price as branch_price, coalesce(bp.is_available, true) as available,
           (pv.status = 'active' and p2.status = 'active' and pv.deleted_at is null and p2.deleted_at is null) as sellable
      into v_var
    from public.product_variants pv
    join public.products p2 on p2.id = pv.product_id
    left join public.units u on u.id = p2.unit_id
    left join public.branch_products bp on bp.variant_id = pv.id and bp.branch_id = v_branch
    where pv.id = (v_item ->> 'variant_id')::uuid and pv.tenant_id = v_tenant;
    if not found then
      raise exception 'Produk tidak ditemukan' using errcode = '22023';
    end if;
    if not v_var.allow_decimal and v_qty <> trunc(v_qty) then
      raise exception 'Kuantitas harus bilangan bulat untuk satuan ini' using errcode = '22023';
    end if;

    -- price must be one of the legitimate price points for this variant
    v_allowed := v_price = coalesce(v_var.branch_price, v_var.sell_price)
      or (v_var.member_price is not null and v_is_member and v_price = v_var.member_price)
      or (v_var.wholesale_price is not null and v_qty >= v_var.wholesale_min_qty and v_price = v_var.wholesale_price);
    if not v_allowed or not v_var.sellable or not v_var.available then
      if v_source = 'online' then
        raise exception 'Harga / status produk telah berubah, muat ulang katalog' using errcode = 'P0005';
      end if;
      v_needs_review := true;
      v_review := concat_ws('; ', v_review, 'Harga offline berbeda dengan harga server');
    end if;

    v_line_sub := round(v_price * v_qty);
    if v_line_sub <> (v_item ->> 'line_subtotal')::bigint
       or (v_item ->> 'discount_amount')::bigint < 0
       or (v_item ->> 'discount_amount')::bigint > v_line_sub
       or (v_item ->> 'line_total')::bigint <> v_line_sub - (v_item ->> 'discount_amount')::bigint then
      raise exception 'Perhitungan item tidak konsisten' using errcode = '22023';
    end if;
    v_sum_sub := v_sum_sub + v_line_sub;
    v_sum_disc := v_sum_disc + (v_item ->> 'discount_amount')::bigint;
    v_sum_cost := v_sum_cost + round(v_var.cost_price * v_qty);
  end loop;

  if v_sum_sub <> v_subtotal or v_sum_disc <> v_item_disc then
    raise exception 'Subtotal tidak konsisten' using errcode = '22023';
  end if;
  if v_trx_disc < 0 or v_trx_disc > v_subtotal - v_item_disc then
    raise exception 'Diskon transaksi tidak valid' using errcode = '22023';
  end if;
  if v_taxable <> v_subtotal - v_item_disc - v_trx_disc then
    raise exception 'Dasar pengenaan pajak tidak konsisten' using errcode = '22023';
  end if;
  if v_grand <> v_taxable + (case when v_tax_inclusive then 0 else v_tax end) + v_shipping then
    raise exception 'Grand total tidak konsisten' using errcode = '22023';
  end if;

  -- ---- Payments ----------------------------------------------------
  if jsonb_typeof(coalesce(p -> 'payments', '[]'::jsonb)) <> 'array' then
    raise exception 'Data pembayaran tidak valid' using errcode = '22023';
  end if;
  for v_pay in select * from jsonb_array_elements(coalesce(p -> 'payments', '[]'::jsonb)) loop
    select id, type, is_active into v_pm from public.payment_methods
    where id = (v_pay ->> 'payment_method_id')::uuid and tenant_id = v_tenant;
    if not found or not v_pm.is_active then
      raise exception 'Metode pembayaran tidak valid' using errcode = '22023';
    end if;
    if v_pm.type = 'credit' then
      raise exception 'Gunakan sisa tagihan (due) untuk pembayaran tempo' using errcode = '22023';
    end if;
    if (v_pay ->> 'amount')::bigint <= 0 or (v_pay ->> 'tendered')::bigint < (v_pay ->> 'amount')::bigint then
      raise exception 'Nominal pembayaran tidak valid' using errcode = '22023';
    end if;
    if v_pm.type <> 'cash' and (v_pay ->> 'tendered')::bigint <> (v_pay ->> 'amount')::bigint then
      raise exception 'Kembalian hanya berlaku untuk pembayaran tunai' using errcode = '22023';
    end if;
    v_paid := v_paid + (v_pay ->> 'amount')::bigint;
    v_tendered := v_tendered + (v_pay ->> 'tendered')::bigint;
    v_change := v_change + ((v_pay ->> 'tendered')::bigint - (v_pay ->> 'amount')::bigint);
  end loop;

  if v_paid + v_due <> v_grand or v_due < 0 then
    raise exception 'Total pembayaran tidak sesuai tagihan' using errcode = '22023';
  end if;
  if v_change <> v_change_in then
    raise exception 'Kembalian tidak konsisten' using errcode = '22023';
  end if;
  if v_due > 0 then
    if v_customer is null then
      raise exception 'Penjualan tempo wajib memilih pelanggan' using errcode = '22023';
    end if;
    if not v_settings.allow_credit_sales then
      raise exception 'Penjualan tempo dinonaktifkan' using errcode = '22023';
    end if;
    if not app.user_has_permission(v_user, v_tenant, 'sales.credit') then
      raise exception 'Tidak memiliki izin penjualan tempo' using errcode = '42501';
    end if;
  end if;

  -- ---- Stock check (row locks in deterministic order: no deadlocks) --
  for r in
    select (e ->> 'variant_id')::uuid as variant_id, sum((e ->> 'quantity')::numeric) as qty
    from jsonb_array_elements(p -> 'items') e group by 1 order by 1
  loop
    select p2.track_stock, p2.name into v_var
    from public.product_variants pv join public.products p2 on p2.id = pv.product_id
    where pv.id = r.variant_id;
    if v_var.track_stock then
      insert into public.stock_balances (tenant_id, warehouse_id, variant_id, quantity)
      values (v_tenant, v_wh, r.variant_id, 0) on conflict do nothing;
      select quantity into v_bal from public.stock_balances
      where warehouse_id = v_wh and variant_id = r.variant_id for update;
      if v_bal < r.qty then
        if v_source = 'online' and not v_settings.allow_negative_stock then
          raise exception 'Stok % tidak cukup (tersedia %)', v_var.name, v_bal using errcode = 'P0002';
        end if;
        v_needs_review := true;
        v_review := concat_ws('; ', v_review, 'Stok minus: ' || v_var.name);
      end if;
    end if;
  end loop;

  -- ---- Write --------------------------------------------------------
  v_invoice := app.next_document_number(v_tenant, v_branch, 'sale', coalesce(v_settings.invoice_prefix, 'INV'));

  insert into public.sales (
    id, tenant_id, client_tx_id, invoice_number, branch_id, warehouse_id, cashier_id, customer_id,
    cash_session_id, status, payment_status, price_tier, subtotal, item_discount_total, transaction_discount,
    taxable_amount, tax_rate_bp, tax_inclusive, tax_amount, shipping_fee, grand_total, paid_amount,
    tendered_amount, change_amount, due_amount, due_date, total_cost, note, source, device_id,
    client_created_at, needs_review, review_reason
  ) values (
    v_sale_id, v_tenant, v_tx, v_invoice, v_branch, v_wh, v_user, v_customer,
    (select cs.id from public.cash_sessions cs where cs.tenant_id = v_tenant and cs.branch_id = v_branch
       and cs.cashier_id = v_user and cs.closed_at is null limit 1),
    'completed',
    case when v_due = 0 then 'paid' when v_paid > 0 then 'partial' else 'unpaid' end::public.payment_status,
    coalesce(p ->> 'price_tier', 'retail'), v_subtotal, v_item_disc, v_trx_disc,
    v_taxable, v_tax_rate, v_tax_inclusive, v_tax, v_shipping, v_grand, v_paid,
    v_tendered, v_change, v_due, nullif(p ->> 'due_date', '')::date, v_sum_cost,
    left(nullif(p ->> 'note', ''), 500), v_source, left(p ->> 'device_id', 64),
    nullif(p ->> 'client_created_at', '')::timestamptz, v_needs_review, v_review
  );

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    select pv.id, pv.sku, pv.name as vname, pv.cost_price, p2.name as pname, p2.track_stock into v_var
    from public.product_variants pv join public.products p2 on p2.id = pv.product_id
    where pv.id = (v_item ->> 'variant_id')::uuid;

    insert into public.sale_items (
      tenant_id, sale_id, variant_id, product_name, variant_name, sku, quantity, unit_price, price_tier,
      unit_cost, line_subtotal, discount_amount, line_total
    ) values (
      v_tenant, v_sale_id, v_var.id, v_var.pname, v_var.vname, v_var.sku,
      (v_item ->> 'quantity')::numeric, (v_item ->> 'unit_price')::bigint, coalesce(v_item ->> 'price_tier', 'retail'),
      v_var.cost_price, (v_item ->> 'line_subtotal')::bigint, (v_item ->> 'discount_amount')::bigint,
      (v_item ->> 'line_total')::bigint
    ) returning id into v_item_id;

    if (v_item ->> 'discount_amount')::bigint > 0 then
      insert into public.sale_discounts (tenant_id, sale_id, sale_item_id, scope, kind, value, amount, reason)
      values (v_tenant, v_sale_id, v_item_id, 'item',
              coalesce(v_item ->> 'discount_kind', 'amount')::public.discount_kind,
              coalesce((v_item ->> 'discount_value')::bigint, (v_item ->> 'discount_amount')::bigint),
              (v_item ->> 'discount_amount')::bigint, v_item ->> 'discount_reason');
    end if;

    if v_var.track_stock then
      insert into public.stock_movements (
        tenant_id, branch_id, warehouse_id, variant_id, movement_type, quantity, unit_cost,
        reference_type, reference_id, note, created_by
      ) values (
        v_tenant, v_branch, v_wh, v_var.id, 'sale', -((v_item ->> 'quantity')::numeric), v_var.cost_price,
        'sale', v_sale_id, v_invoice, v_user
      );
    end if;
  end loop;

  if v_trx_disc > 0 then
    insert into public.sale_discounts (tenant_id, sale_id, scope, kind, value, amount, reason)
    values (v_tenant, v_sale_id, 'transaction',
            coalesce(p #>> '{transaction_discount_input,kind}', 'amount')::public.discount_kind,
            coalesce((p #>> '{transaction_discount_input,value}')::bigint, v_trx_disc),
            v_trx_disc, p #>> '{transaction_discount_input,reason}');
  end if;

  for v_pay in select * from jsonb_array_elements(coalesce(p -> 'payments', '[]'::jsonb)) loop
    insert into public.sale_payments (tenant_id, sale_id, payment_method_id, type, amount, tendered, reference)
    select v_tenant, v_sale_id, pm.id, pm.type, (v_pay ->> 'amount')::bigint, (v_pay ->> 'tendered')::bigint,
           left(nullif(v_pay ->> 'reference', ''), 100)
    from public.payment_methods pm where pm.id = (v_pay ->> 'payment_method_id')::uuid;
  end loop;

  if v_due > 0 then
    insert into public.receivables (tenant_id, customer_id, sale_id, branch_id, original_amount, due_date)
    values (v_tenant, v_customer, v_sale_id, v_branch, v_due,
            coalesce(nullif(p ->> 'due_date', '')::date, (now() at time zone v_settings.timezone)::date + 30));
  end if;

  if v_customer is not null then
    update public.customers set total_spent = total_spent + v_grand where id = v_customer;
  end if;

  if v_source = 'offline' then
    insert into public.sync_events (tenant_id, device_id, client_event_id, event_type, status, entity_id, error)
    values (v_tenant, coalesce(p ->> 'device_id', 'unknown'), v_tx, 'sale.create',
            case when v_needs_review then 'conflict' else 'applied' end::public.sync_event_status,
            v_sale_id, v_review)
    on conflict do nothing;
  end if;

  return jsonb_build_object('sale_id', v_sale_id, 'invoice_number', v_invoice, 'duplicate', false,
                            'needs_review', v_needs_review, 'review_reason', v_review);
end;
$$;
revoke all on function public.commit_sale(jsonb) from public, anon, authenticated;
grant execute on function public.commit_sale(jsonb) to service_role;

-- ---------------------------------------------------------------------
-- void_sale — reverses exactly the stock movements of the sale.
-- ---------------------------------------------------------------------
create or replace function public.void_sale(p_tenant uuid, p_actor uuid, p_sale_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale public.sales;
  v_rec public.receivables;
  m record;
begin
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'Alasan pembatalan wajib diisi' using errcode = '22023';
  end if;
  select * into v_sale from public.sales where id = p_sale_id and tenant_id = p_tenant for update;
  if not found then
    raise exception 'Transaksi tidak ditemukan' using errcode = '22023';
  end if;
  if not app.user_has_permission(p_actor, p_tenant, 'sales.void')
     or not app.user_can_access_branch(p_actor, p_tenant, v_sale.branch_id) then
    raise exception 'Tidak memiliki izin membatalkan transaksi' using errcode = '42501';
  end if;
  if v_sale.status <> 'completed' then
    raise exception 'Transaksi berstatus % tidak dapat dibatalkan', v_sale.status using errcode = '22023';
  end if;
  if exists (select 1 from public.sale_returns where sale_id = p_sale_id) then
    raise exception 'Transaksi yang sudah diretur tidak dapat dibatalkan' using errcode = '22023';
  end if;

  select * into v_rec from public.receivables where sale_id = p_sale_id for update;
  if found then
    if v_rec.paid_amount > 0 then
      raise exception 'Piutang transaksi ini sudah dibayar sebagian; proses retur sebagai gantinya' using errcode = '22023';
    end if;
    update public.receivables set status = 'canceled' where id = v_rec.id;
  end if;

  for m in
    select warehouse_id, branch_id, variant_id, sum(quantity) as qty, max(unit_cost) as unit_cost
    from public.stock_movements
    where tenant_id = p_tenant and reference_type = 'sale' and reference_id = p_sale_id and movement_type = 'sale'
    group by warehouse_id, branch_id, variant_id
  loop
    insert into public.stock_movements (tenant_id, branch_id, warehouse_id, variant_id, movement_type, quantity,
                                        unit_cost, reference_type, reference_id, note, created_by)
    values (p_tenant, m.branch_id, m.warehouse_id, m.variant_id, 'sale_void', -m.qty, m.unit_cost,
            'sale', p_sale_id, 'Void ' || v_sale.invoice_number, p_actor);
  end loop;

  update public.sales
    set status = 'voided', voided_at = now(), voided_by = p_actor, void_reason = left(trim(p_reason), 300)
  where id = p_sale_id;

  if v_sale.customer_id is not null then
    update public.customers set total_spent = greatest(total_spent - v_sale.grand_total, 0) where id = v_sale.customer_id;
  end if;

  insert into public.audit_logs (tenant_id, actor_id, action, entity_type, entity_id, old_data, new_data)
  values (p_tenant, p_actor, 'void', 'sales', p_sale_id::text,
          jsonb_build_object('status', v_sale.status),
          jsonb_build_object('status', 'voided', 'reason', p_reason));

  return jsonb_build_object('sale_id', p_sale_id, 'status', 'voided');
end;
$$;
revoke all on function public.void_sale(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_sale(uuid, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------
-- Manual stock adjustment (initial stock / correction / damage).
-- Called by the server for users with inventory.manage.
-- ---------------------------------------------------------------------
create or replace function public.adjust_stock(
  p_tenant uuid, p_actor uuid, p_warehouse uuid, p_variant uuid,
  p_type public.stock_movement_type, p_quantity numeric, p_note text
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branch uuid;
  v_cost bigint;
  v_signed numeric(14,3);
  v_after numeric(14,3);
  v_ref uuid := gen_random_uuid();
begin
  if p_type not in ('initial', 'adjustment_in', 'adjustment_out', 'damage') then
    raise exception 'Jenis penyesuaian tidak valid' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Kuantitas harus lebih dari 0' using errcode = '22023';
  end if;
  select branch_id into v_branch from public.warehouses where id = p_warehouse and tenant_id = p_tenant;
  if v_branch is null then
    raise exception 'Gudang tidak ditemukan' using errcode = '22023';
  end if;
  if not app.user_has_permission(p_actor, p_tenant, 'inventory.manage')
     or not app.user_can_access_branch(p_actor, p_tenant, v_branch) then
    raise exception 'Tidak memiliki izin mengubah stok' using errcode = '42501';
  end if;
  select cost_price into v_cost from public.product_variants where id = p_variant and tenant_id = p_tenant;
  if not found then
    raise exception 'Produk tidak ditemukan' using errcode = '22023';
  end if;
  v_signed := case when p_type in ('initial', 'adjustment_in') then p_quantity else -p_quantity end;
  insert into public.stock_movements (tenant_id, branch_id, warehouse_id, variant_id, movement_type, quantity,
                                      unit_cost, reference_type, reference_id, note, created_by)
  values (p_tenant, v_branch, p_warehouse, p_variant, p_type, v_signed, v_cost, 'adjustment', v_ref,
          left(p_note, 300), p_actor)
  returning balance_after into v_after;
  return v_after;
end;
$$;
revoke all on function public.adjust_stock(uuid, uuid, uuid, uuid, public.stock_movement_type, numeric, text) from public, anon, authenticated;
grant execute on function public.adjust_stock(uuid, uuid, uuid, uuid, public.stock_movement_type, numeric, text) to service_role;
