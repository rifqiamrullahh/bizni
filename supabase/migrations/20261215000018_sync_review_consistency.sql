-- Keep offline sync bookkeeping aligned with the persisted sale review flag.
-- The sales BEFORE INSERT trigger may set needs_review after commit_sale has
-- computed its local variables, so sync_events must derive its status from the
-- inserted sale row rather than relying only on the caller's local flag.

create or replace function app.flag_sync_event_for_sale_review()
returns trigger
language plpgsql
security definer
set search_path = public, app
as $$
declare
  v_reason text;
begin
  if new.event_type = 'sale.create' and new.entity_id is not null then
    select s.review_reason into v_reason
    from public.sales s
    where s.tenant_id = new.tenant_id
      and s.id = new.entity_id
      and s.needs_review;

    if found then
      new.status := 'conflict';
      new.error := coalesce(v_reason, new.error);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app.flag_sync_event_for_sale_review() from public, anon, authenticated;
drop trigger if exists trg_sync_event_sale_review on public.sync_events;
create trigger trg_sync_event_sale_review
  before insert on public.sync_events
  for each row execute function app.flag_sync_event_for_sale_review();
