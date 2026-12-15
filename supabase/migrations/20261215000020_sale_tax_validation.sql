-- Defense in depth: independently recompute tax from persisted tenant settings.
create or replace function app.guard_sale_tax_calculation()
returns trigger
language plpgsql
security definer
set search_path = public, app
as $$
declare
  v_enabled boolean;
  v_rate integer;
  v_inclusive boolean;
  v_expected bigint;
begin
  select tax_enabled, tax_rate_bp, tax_inclusive
    into v_enabled, v_rate, v_inclusive
  from public.store_settings
  where tenant_id = new.tenant_id;

  if not found then
    raise exception 'Pengaturan pajak toko tidak ditemukan' using errcode = '22023';
  end if;

  if not v_enabled then
    if new.tax_rate_bp <> 0 or new.tax_amount <> 0 or new.tax_inclusive then
      raise exception 'Pajak tidak aktif untuk toko ini' using errcode = '22023';
    end if;
    return new;
  end if;

  if new.tax_rate_bp <> v_rate or new.tax_inclusive is distinct from v_inclusive then
    raise exception 'Konfigurasi pajak tidak sesuai pengaturan toko' using errcode = '22023';
  end if;

  if v_rate = 0 or new.taxable_amount = 0 then
    v_expected := 0;
  elsif v_inclusive then
    v_expected := new.taxable_amount
      - round((new.taxable_amount::numeric * 10000) / (10000 + v_rate))::bigint;
  else
    v_expected := round((new.taxable_amount::numeric * v_rate) / 10000)::bigint;
  end if;

  if new.tax_amount <> v_expected then
    raise exception 'Nominal pajak tidak konsisten dengan tarif toko' using errcode = '22023';
  end if;

  return new;
end;
$$;
revoke all on function app.guard_sale_tax_calculation() from public, anon, authenticated;
drop trigger if exists trg_sales_tax_calculation on public.sales;
create trigger trg_sales_tax_calculation
  before insert on public.sales
  for each row execute function app.guard_sale_tax_calculation();
