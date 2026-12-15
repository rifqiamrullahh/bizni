-- Enforce that each purchase-return line references an item from the same
-- purchase as its parent return, and that the returned variant matches.
alter table public.purchase_items
  add constraint purchase_items_return_scope_unique
  unique (tenant_id, id, purchase_id, variant_id);

alter table public.purchase_returns
  add constraint purchase_returns_scope_unique
  unique (tenant_id, id, purchase_id);

alter table public.purchase_return_items
  add column purchase_id uuid;

update public.purchase_return_items pri
set purchase_id = pr.purchase_id
from public.purchase_returns pr
where pr.tenant_id = pri.tenant_id
  and pr.id = pri.purchase_return_id;

alter table public.purchase_return_items
  alter column purchase_id set not null;

alter table public.purchase_return_items
  add constraint purchase_return_items_parent_purchase_fk
  foreign key (tenant_id, purchase_return_id, purchase_id)
  references public.purchase_returns (tenant_id, id, purchase_id)
  on delete cascade;

alter table public.purchase_return_items
  add constraint purchase_return_items_purchase_item_scope_fk
  foreign key (tenant_id, purchase_item_id, purchase_id, variant_id)
  references public.purchase_items (tenant_id, id, purchase_id, variant_id);
