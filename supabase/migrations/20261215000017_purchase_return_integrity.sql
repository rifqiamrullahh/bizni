-- =====================================================================
-- Bizni — 0017 Purchase return relational integrity
-- Ensure returned purchase items belong to the return's purchase and
-- reference the same product variant.
-- =====================================================================

create or replace function app.validate_purchase_return_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_return_purchase_id uuid;
  v_item_purchase_id uuid;
  v_item_variant_id uuid;
begin
  select r.purchase_id
    into v_return_purchase_id
  from public.purchase_returns r
  where r.tenant_id = new.tenant_id
    and r.id = new.purchase_return_id;

  if v_return_purchase_id is null then
    raise exception 'Dokumen retur pembelian tidak ditemukan' using errcode = '23503';
  end if;

  select i.purchase_id, i.variant_id
    into v_item_purchase_id, v_item_variant_id
  from public.purchase_items i
  where i.tenant_id = new.tenant_id
    and i.id = new.purchase_item_id;

  if v_item_purchase_id is null then
    raise exception 'Item pembelian tidak ditemukan' using errcode = '23503';
  end if;

  if v_item_purchase_id <> v_return_purchase_id then
    raise exception 'Item retur harus berasal dari pembelian yang sama' using errcode = '23514';
  end if;

  if v_item_variant_id <> new.variant_id then
    raise exception 'Varian item retur tidak sesuai dengan item pembelian' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function app.validate_purchase_return_item() from public, anon, authenticated;
create trigger trg_purchase_return_item_integrity
before insert or update on public.purchase_return_items
for each row execute function app.validate_purchase_return_item();
