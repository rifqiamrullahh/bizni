-- =====================================================================
-- Bizni — 0018 Database-enforced sale discount and tax invariants
-- This trigger protects the ledger even if a future server caller regresses.
-- =====================================================================

create or replace function app.validate_sale_financial_policy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.store_settings;
  v_expected_tax bigint := 0;
  v_effective_discount_bp bigint := 0;
begin
  select * into v_settings
  from public.store_settings
  where tenant_id = new.tenant_id;

  if not found then
    raise exception 'Pengaturan toko tidak ditemukan' using errcode = '23514';
  end if;

  -- Tax policy is recalculated in the database, not trusted from the caller.
  if v_settings.tax_enabled then
    if new.tax_rate_bp <> v_settings.tax_rate_bp
       or new.tax_inclusive <> v_settings.tax_inclusive
       or new.tax_rate_bp < 0
       or new.tax_rate_bp > 10000 then
      raise exception 'Konfigurasi pajak transaksi tidak valid' using errcode = '23514';
    end if;

    if new.tax_rate_bp > 0 and new.taxable_amount > 0 then
      if new.tax_inclusive then
        v_expected_tax := new.taxable_amount
          - round(new.taxable_amount::numeric * 10000 / (10000 + new.tax_rate_bp))::bigint;
      else
        v_expected_tax := round(new.taxable_amount::numeric * new.tax_rate_bp / 10000)::bigint;
      end if;
    end if;
  else
    if new.tax_rate_bp <> 0 or new.tax_amount <> 0 or new.tax_inclusive then
      raise exception 'Pajak tidak aktif untuk toko ini' using errcode = '23514';
    end if;
  end if;

  if new.tax_amount <> v_expected_tax then
    raise exception 'Nominal pajak transaksi tidak konsisten' using errcode = '23514';
  end if;

  -- The cashier discount ceiling applies to online and offline transactions.
  if new.subtotal > 0
     and not app.user_has_permission(new.cashier_id, new.tenant_id, 'sales.discount') then
    v_effective_discount_bp := round(
      (new.item_discount_total + new.transaction_discount)::numeric * 10000 / new.subtotal
    )::bigint;
    if v_effective_discount_bp > v_settings.max_cashier_discount_bp then
      raise exception 'Diskon melebihi batas kasir (% persen)', v_settings.max_cashier_discount_bp::numeric / 100
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function app.validate_sale_financial_policy() from public, anon, authenticated;
create trigger trg_sales_financial_policy
before insert on public.sales
for each row execute function app.validate_sale_financial_policy();
